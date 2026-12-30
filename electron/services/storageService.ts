import { app, dialog } from 'electron';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import type {
  AppSettings,
  BookProject,
  BookSearchMatch,
  SessionDocument,
  SessionSummary
} from '../types';
import { DEFAULT_OLLAMA_PROMPT } from './ollamaService';

interface BootstrapConfig {
  customDataDir?: string;
}

function getAppUserData(): string {
  const dir = app.getPath('userData');
  mkdirSync(dir, { recursive: true });
  return dir;
}

function getBootstrapPath(): string {
  return join(getAppUserData(), 'bootstrap.json');
}

function loadBootstrap(): BootstrapConfig {
  const p = getBootstrapPath();
  if (!existsSync(p)) return {};
  try {
    return JSON.parse(readFileSync(p, 'utf8')) as BootstrapConfig;
  } catch {
    return {};
  }
}

/**
 * Atomic file write: write to a temporary file first, then rename into place
 * so a sudden power loss or crash can never corrupt a saved chapter or book file.
 */
function writeFileAtomic(filePath: string, content: string): void {
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmpPath, content, 'utf8');
  try {
    renameSync(tmpPath, filePath);
  } catch {
    // Fallback on rare Windows file-lock contention
    writeFileSync(filePath, content, 'utf8');
    try {
      rmSync(tmpPath, { force: true });
    } catch {
      // ignore
    }
  }
}

function saveBootstrap(cfg: BootstrapConfig): void {
  writeFileAtomic(getBootstrapPath(), JSON.stringify(cfg, null, 2));
}

function getDataRoot(): string {
  const cfg = loadBootstrap();
  const dir = cfg.customDataDir && cfg.customDataDir.trim() ? cfg.customDataDir.trim() : getAppUserData();
  mkdirSync(dir, { recursive: true });
  return dir;
}

function getSessionsDir(): string {
  const dir = join(getDataRoot(), 'sessions');
  mkdirSync(dir, { recursive: true });
  return dir;
}

function getSettingsPath(): string {
  return join(getAppUserData(), 'settings.json');
}

function getBooksPath(): string {
  return join(getDataRoot(), 'books.json');
}

function copyDataToDirectory(fromRoot: string, toRoot: string): void {
  mkdirSync(toRoot, { recursive: true });
  const fromBooks = join(fromRoot, 'books.json');
  const toBooks = join(toRoot, 'books.json');
  if (existsSync(fromBooks) && !existsSync(toBooks)) {
    copyFileSync(fromBooks, toBooks);
  }
  const fromSessions = join(fromRoot, 'sessions');
  const toSessions = join(toRoot, 'sessions');
  if (existsSync(fromSessions)) {
    mkdirSync(toSessions, { recursive: true });
    for (const file of readdirSync(fromSessions)) {
      if (!file.endsWith('.json')) continue;
      const src = join(fromSessions, file);
      const dst = join(toSessions, file);
      if (!existsSync(dst)) {
        copyFileSync(src, dst);
      }
    }
  }
}

export async function pickCustomDataDirectory(): Promise<{
  canceled: boolean;
  dataDir?: string;
}> {
  const result = await dialog.showOpenDialog({
    title: '选择本地存档目录（可选择 D 盘或同步盘文件夹）',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }
  const nextDir = result.filePaths[0];
  const prevDir = getDataRoot();
  if (prevDir !== nextDir) {
    copyDataToDirectory(prevDir, nextDir);
  }
  saveBootstrap({ customDataDir: nextDir });
  return { canceled: false, dataDir: nextDir };
}

export function resetCustomDataDirectory(): string {
  const prevDir = getDataRoot();
  const defaultDir = getAppUserData();
  if (prevDir !== defaultDir) {
    copyDataToDirectory(prevDir, defaultDir);
  }
  saveBootstrap({});
  return defaultDir;
}

function createDefaultBook(): BookProject {
  const now = Date.now();
  return {
    id: 'book_default',
    scenarioId: 'novel',
    name: '默认作品',
    createdAt: now,
    updatedAt: now,
    volumes: [
      {
        id: 'vol_default',
        name: '第一篇 · 正文',
        createdAt: now
      }
    ],
    storyBible: {
      glossary: '',
      outline: '',
      characters: [],
      plotEvents: [],
      autoExtract: false
    }
  };
}

function normalizeBook(book: BookProject): BookProject {
  const scenarioId = book.scenarioId || 'novel';
  const volumes =
    Array.isArray(book.volumes) && book.volumes.length > 0
      ? book.volumes
      : [
          {
            id: `vol_${book.id}_1`,
            name: '第一篇 · 正文',
            createdAt: book.createdAt || Date.now()
          }
        ];
  return {
    ...book,
    scenarioId,
    volumes
  };
}

export function listBooks(): BookProject[] {
  const p = getBooksPath();
  if (!existsSync(p)) {
    const initial = [createDefaultBook()];
    writeFileSync(p, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const parsed = JSON.parse(readFileSync(p, 'utf8')) as BookProject[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      const initial = [createDefaultBook()];
      writeFileSync(p, JSON.stringify(initial, null, 2), 'utf8');
      return initial;
    }
    return parsed.map(normalizeBook).sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    const initial = [createDefaultBook()];
    writeFileSync(p, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
}

export function saveBook(book: BookProject): BookProject[] {
  const books = listBooks();
  const updated: BookProject = normalizeBook({ ...book, updatedAt: Date.now() });
  const idx = books.findIndex((b) => b.id === updated.id);
  if (idx >= 0) {
    books[idx] = updated;
  } else {
    books.unshift(updated);
  }
  writeFileAtomic(getBooksPath(), JSON.stringify(books, null, 2));
  return books.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function deleteBook(bookId: string): BookProject[] {
  let books = listBooks().filter((b) => b.id !== bookId);
  if (books.length === 0) {
    books = [createDefaultBook()];
  }
  writeFileAtomic(getBooksPath(), JSON.stringify(books, null, 2));
  return books;
}

export function getDefaultSettings(): AppSettings {
  return {
    language: 'auto',
    scenarioId: 'novel',
    activeBookId: 'book_default',
    activeBookByScenario: { novel: 'book_default' },
    whisperModelPath: '',
    whisperThreads: 4,
    ollamaEnabled: true,
    aiProvider: 'builtin',
    enableThinking: false,
    builtinLlmModelPath: '',
    ollamaBaseUrl: 'http://127.0.0.1:11434',
    ollamaModel: '',
    ollamaPrompt: DEFAULT_OLLAMA_PROMPT,
    vadSilenceMs: 900,
    maxChunkMs: 8000,
    vadThreshold: 0.015,
    modelDownloadMirror: 'hf-mirror',
    voiceCommandsEnabled: true
  };
}

export function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  const p = getSettingsPath();
  if (!existsSync(p)) {
    return defaults;
  }
  try {
    const parsed = JSON.parse(readFileSync(p, 'utf8')) as Partial<AppSettings>;
    const merged = { ...defaults, ...parsed };
    // Auto-upgrade legacy default novel prompt to the updated version
    if (
      merged.scenarioId === 'novel' &&
      merged.ollamaPrompt.startsWith('你是小说口述校对员。请对下面这段作者口述的文本做“最小化校对”。')
    ) {
      merged.ollamaPrompt = DEFAULT_OLLAMA_PROMPT;
    }
    return merged;
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: AppSettings): AppSettings {
  writeFileAtomic(getSettingsPath(), JSON.stringify(settings, null, 2));
  return settings;
}

function getSessionFilePath(id: string): string {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
  return join(getSessionsDir(), `${safeId}.json`);
}

export function getStoragePaths(): {
  dataDir: string;
  sessionsDir: string;
  booksFile: string;
  isCustomDir: boolean;
} {
  const cfg = loadBootstrap();
  return {
    dataDir: getDataRoot(),
    sessionsDir: getSessionsDir(),
    booksFile: getBooksPath(),
    isCustomDir: Boolean(cfg.customDataDir && cfg.customDataDir.trim())
  };
}

export function getExistingSessionFilePath(id: string): string | null {
  const p = getSessionFilePath(id);
  return existsSync(p) ? p : null;
}

export function saveSession(doc: SessionDocument): SessionDocument {
  const updated: SessionDocument = {
    ...doc,
    updatedAt: Date.now()
  };
  const filePath = getSessionFilePath(updated.id);
  writeFileAtomic(filePath, JSON.stringify(updated, null, 2));
  return updated;
}

export function loadSession(id: string): SessionDocument | null {
  const filePath = getSessionFilePath(id);
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(readFileSync(filePath, 'utf8')) as SessionDocument;
  } catch {
    return null;
  }
}

export function deleteSession(id: string): void {
  const filePath = getSessionFilePath(id);
  if (existsSync(filePath)) {
    rmSync(filePath, { force: true });
  }
}

export function listSessions(): SessionSummary[] {
  const dir = getSessionsDir();
  const summaries: SessionSummary[] = [];

  for (const entry of readdirSync(dir)) {
    if (!entry.endsWith('.json')) continue;
    try {
      const raw = readFileSync(join(dir, entry), 'utf8');
      const doc = JSON.parse(raw) as SessionDocument;
      summaries.push({
        id: doc.id,
        bookId: doc.bookId,
        volumeId: doc.volumeId,
        title: doc.title || '未命名文稿',
        createdAt: doc.createdAt || 0,
        updatedAt: doc.updatedAt || doc.createdAt || 0,
        segmentCount: Array.isArray(doc.segments) ? doc.segments.length : 0,
        charCount: (doc.fullText || '').length,
        chapterStatus: doc.chapterStatus || 'draft',
        order: doc.order
      });
    } catch {
      // skip corrupted entry
    }
  }

  return summaries.sort((a, b) => b.updatedAt - a.updatedAt);
}

function escapeHtmlDoc(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function exportFullTextToFile(params: {
  title: string;
  content: string;
  format: 'txt' | 'md' | 'doc';
}): Promise<{ canceled: boolean; filePath?: string }> {
  const safeName = (params.title || '语音转写文稿').replace(/[\\/:*?"<>|]/g, '_');
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: '导出完整文稿',
    defaultPath: `${safeName}.${params.format}`,
    filters:
      params.format === 'doc'
        ? [{ name: 'Word 文档 (.doc)', extensions: ['doc'] }]
        : params.format === 'md'
          ? [{ name: 'Markdown 文档', extensions: ['md'] }]
          : [{ name: '纯文本文档', extensions: ['txt'] }]
  });

  if (canceled || !filePath) {
    return { canceled: true };
  }

  if (params.format === 'doc') {
    const paras = (params.content || '')
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((p) => p.replace(/^[\s\u3000]+/, '').trim())
      .filter(Boolean);
    const html = [
      `<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>${escapeHtmlDoc(params.title || '文稿')}</title><style>body{font-family:"Microsoft YaHei UI","SimSun",serif;font-size:12pt;line-height:1.75;color:#111;}h1{font-size:18pt;margin:12pt 0 14pt;}p{text-indent:2em;margin:0 0 6pt;}</style></head><body>`,
      `<h1>${escapeHtmlDoc(params.title || '文稿')}</h1>`,
      ...paras.map((p) => `<p>${escapeHtmlDoc(p)}</p>`),
      '</body></html>'
    ].join('\n');
    writeFileSync(filePath, '\uFEFF' + html, 'utf8');
  } else {
    writeFileSync(filePath, params.content, 'utf8');
  }
  return { canceled: false, filePath };
}

export async function exportWholeBookToFile(params: {
  bookId: string;
  format: 'txt' | 'md' | 'doc';
  includeStoryBible?: boolean;
}): Promise<{ canceled: boolean; filePath?: string; chapterCount?: number }> {
  const book = listBooks().find((b) => b.id === params.bookId);
  if (!book) {
    throw new Error('未找到对应的书本/作品');
  }

  const allSummaries = listSessions()
    .filter((s) => (s.bookId || 'book_default') === book.id)
    .sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));

  const defaultVolId = book.volumes[0]?.id || 'vol_default';
  const lines: string[] = [];
  const docHtmlParts: string[] = [];
  let exportedCount = 0;

  if (params.format === 'doc') {
    docHtmlParts.push(
      `<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>${escapeHtmlDoc(book.name)}</title><style>body{font-family:"SimSun","Songti SC",serif;font-size:12pt;line-height:1.75;color:#111;}h1.book-title{text-align:center;font-size:22pt;margin:24pt 0 18pt;}h2.vol-title{font-size:16pt;margin:22pt 0 10pt;border-bottom:1px solid #ccc;padding-bottom:4pt;page-break-before:always;}h3.ch-title{font-size:14pt;margin:18pt 0 8pt;}p.para{text-indent:2em;margin:0 0 6pt;}</style></head><body>`,
      `<h1 class="book-title">《${escapeHtmlDoc(book.name)}》</h1>`
    );
  } else if (params.format === 'md') {
    lines.push(`# ${book.name}`, '');
  } else {
    lines.push(`《${book.name}》`, '='.repeat(32), '');
  }

  if (params.includeStoryBible && book.storyBible) {
    const b = book.storyBible;
    const hasBible =
      b.characters.length > 0 || b.glossary.trim() || b.outline.trim() || b.plotEvents.length > 0;
    if (hasBible && params.format !== 'doc') {
      lines.push(params.format === 'md' ? '## 人物与设定集' : '【人物与设定集】', '');
      for (const ch of b.characters) {
        lines.push(`- ${ch.name}${ch.notes ? `：${ch.notes}` : ''}`);
      }
      if (b.glossary.trim()) {
        lines.push('', `专有名词：${b.glossary.trim()}`);
      }
      if (b.outline.trim()) {
        lines.push('', `大纲框架：\n${b.outline.trim()}`);
      }
      lines.push('', '');
    }
  }

  for (const vol of book.volumes) {
    const volChapters = allSummaries.filter((s) => {
      const assigned =
        s.volumeId && book.volumes.some((v) => v.id === s.volumeId) ? s.volumeId : defaultVolId;
      return assigned === vol.id;
    });

    if (volChapters.length === 0) continue;

    if (params.format === 'doc') {
      docHtmlParts.push(`<h2 class="vol-title">${escapeHtmlDoc(vol.name)}</h2>`);
    } else if (params.format === 'md') {
      lines.push(`## ${vol.name}`, '');
    } else {
      lines.push(`【${vol.name}】`, '');
    }

    for (const chSummary of volChapters) {
      const doc = loadSession(chSummary.id);
      if (!doc) continue;
      exportedCount++;
      if (params.format === 'doc') {
        docHtmlParts.push(`<h3 class="ch-title">${escapeHtmlDoc(doc.title)}</h3>`);
        const paras = (doc.fullText || '')
          .replace(/\r\n/g, '\n')
          .split('\n')
          .map((p) => p.replace(/^[\s\u3000]+/, '').trim())
          .filter(Boolean);
        for (const p of paras) {
          docHtmlParts.push(`<p class="para">${escapeHtmlDoc(p)}</p>`);
        }
      } else if (params.format === 'md') {
        lines.push(`### ${doc.title}`, '', (doc.fullText || '').trim(), '', '');
      } else {
        lines.push(doc.title, '', (doc.fullText || '').trim(), '', '', '');
      }
    }
  }

  if (params.format === 'doc') {
    docHtmlParts.push('</body></html>');
  }

  const safeName = (book.name || '整本导出').replace(/[\\/:*?"<>|]/g, '_');
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: `合并导出整本《${book.name}》`,
    defaultPath: `${safeName}-完整版.${params.format}`,
    filters:
      params.format === 'doc'
        ? [{ name: 'Word 文档 (.doc)', extensions: ['doc'] }]
        : params.format === 'md'
          ? [{ name: 'Markdown 文档', extensions: ['md'] }]
          : [{ name: '纯文本文档', extensions: ['txt'] }]
  });

  if (canceled || !filePath) {
    return { canceled: true };
  }

  if (params.format === 'doc') {
    writeFileSync(filePath, '\uFEFF' + docHtmlParts.join('\n'), 'utf8');
  } else {
    writeFileSync(filePath, lines.join('\n'), 'utf8');
  }
  return { canceled: false, filePath, chapterCount: exportedCount };
}

export function replaceTextAcrossBook(params: {
  bookId: string;
  search: string;
  replace: string;
}): { chaptersUpdated: number; replacements: number } {
  const { bookId, search, replace } = params;
  if (!search) {
    return { chaptersUpdated: 0, replacements: 0 };
  }

  const summaries = listSessions().filter((s) => (s.bookId || 'book_default') === bookId);
  let chaptersUpdated = 0;
  let replacements = 0;

  for (const s of summaries) {
    const doc = loadSession(s.id);
    if (!doc || !doc.fullText) continue;
    const parts = doc.fullText.split(search);
    if (parts.length > 1) {
      replacements += parts.length - 1;
      chaptersUpdated += 1;
      saveSession({
        ...doc,
        fullText: parts.join(replace),
        isManuallyEdited: true
      });
    }
  }

  return { chaptersUpdated, replacements };
}

export function getBookCharacterStats(params: {
  bookId: string;
  names: string[];
}): Record<string, { chapterCount: number; lastChapterTitle: string }> {
  const { bookId, names } = params;
  const cleanNames = names.map((n) => n.trim()).filter(Boolean);
  const stats: Record<string, { chapterCount: number; lastChapterTitle: string }> = {};
  if (cleanNames.length === 0) return stats;

  for (const n of cleanNames) {
    stats[n] = { chapterCount: 0, lastChapterTitle: '' };
  }

  const summaries = listSessions()
    .filter((s) => (s.bookId || 'book_default') === bookId)
    .sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));

  for (const s of summaries) {
    const doc = loadSession(s.id);
    if (!doc || !doc.fullText) continue;
    for (const n of cleanNames) {
      if (doc.fullText.includes(n)) {
        stats[n].chapterCount += 1;
        stats[n].lastChapterTitle = doc.title || s.title;
      }
    }
  }

  return stats;
}

export function searchTextAcrossBook(params: {
  bookId: string;
  query: string;
}): BookSearchMatch[] {
  const { bookId, query } = params;
  const q = query.trim();
  if (!q) return [];
  const lowerQ = q.toLowerCase();

  const summaries = listSessions()
    .filter((s) => (s.bookId || 'book_default') === bookId)
    .sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));

  const results: BookSearchMatch[] = [];

  for (const s of summaries) {
    const doc = loadSession(s.id);
    if (!doc) continue;
    const text = doc.fullText || '';
    const lowerText = text.toLowerCase();

    const snippets: Array<{ before: string; match: string; after: string }> = [];
    let matchCount = 0;
    let from = 0;
    while (from < lowerText.length) {
      const idx = lowerText.indexOf(lowerQ, from);
      if (idx === -1) break;
      matchCount++;
      if (snippets.length < 5) {
        const start = Math.max(0, idx - 26);
        const end = Math.min(text.length, idx + q.length + 38);
        snippets.push({
          before: (start > 0 ? '…' : '') + text.slice(start, idx).replace(/\s+/g, ' '),
          match: text.slice(idx, idx + q.length),
          after: text.slice(idx + q.length, end).replace(/\s+/g, ' ') + (end < text.length ? '…' : '')
        });
      }
      from = idx + q.length;
    }

    const titleHit = (doc.title || '').toLowerCase().includes(lowerQ);
    if (matchCount > 0 || titleHit) {
      results.push({
        sessionId: doc.id,
        title: doc.title || '未命名章节',
        volumeId: doc.volumeId,
        matchCount: matchCount || 1,
        snippets:
          snippets.length > 0
            ? snippets
            : [{ before: '【标题命中】', match: doc.title || '', after: '' }]
      });
    }
  }

  return results;
}

export function updateSessionMeta(params: {
  id: string;
  patch: Partial<Pick<SessionDocument, 'title' | 'volumeId' | 'chapterStatus' | 'order'>>;
}): SessionDocument | null {
  const doc = loadSession(params.id);
  if (!doc) return null;
  return saveSession({
    ...doc,
    ...params.patch
  });
}

export function renumberBookChapters(params: {
  bookId: string;
  volumeId?: string;
}): { updatedCount: number } {
  const book = listBooks().find((b) => b.id === params.bookId);
  if (!book) return { updatedCount: 0 };

  const allSummaries = listSessions().filter((s) => (s.bookId || 'book_default') === book.id);
  const defaultVolId = book.volumes[0]?.id || 'vol_default';
  const targetVols = params.volumeId
    ? book.volumes.filter((v) => v.id === params.volumeId)
    : book.volumes;

  let seq = 1;
  let updatedCount = 0;

  for (const vol of targetVols) {
    const volChapters = allSummaries
      .filter((s) => {
        const assigned =
          s.volumeId && book.volumes.some((v) => v.id === s.volumeId) ? s.volumeId : defaultVolId;
        return assigned === vol.id;
      })
      .sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));

    for (const s of volChapters) {
      const doc = loadSession(s.id);
      if (!doc) continue;
      // Preserve custom subtitle after existing "第X章" prefix if present
      const stripped = (doc.title || '')
        .replace(/^第\s*\d+\s*章[\s·:：-]*/, '')
        .trim();
      const nextTitle = stripped ? `第${seq}章 ${stripped}` : `第${seq}章`;
      if (doc.title !== nextTitle || doc.order !== seq) {
        saveSession({
          ...doc,
          title: nextTitle,
          order: seq
        });
        updatedCount++;
      }
      seq++;
    }
  }

  return { updatedCount };
}

interface BookBackupBundle {
  format: 'voicescribe-book-backup-v1';
  exportedAt: number;
  book: BookProject;
  sessions: SessionDocument[];
}

function buildBookBackupBundle(bookId: string): BookBackupBundle {
  const book = listBooks().find((b) => b.id === bookId);
  if (!book) throw new Error('未找到对应的书本');
  const summaries = listSessions().filter((s) => (s.bookId || 'book_default') === book.id);
  const sessions: SessionDocument[] = [];
  for (const s of summaries) {
    const doc = loadSession(s.id);
    if (doc) sessions.push(doc);
  }
  return {
    format: 'voicescribe-book-backup-v1',
    exportedAt: Date.now(),
    book,
    sessions
  };
}

export async function exportBookBackupToFile(
  bookId: string
): Promise<{ canceled: boolean; filePath?: string; chapterCount?: number }> {
  const bundle = buildBookBackupBundle(bookId);
  const safeName = (bundle.book.name || '书本备份').replace(/[\\/:*?"<>|]/g, '_');
  const dateStr = new Date().toISOString().slice(0, 10);
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: `导出整书备份包《${bundle.book.name}》`,
    defaultPath: `${safeName}-备份-${dateStr}.vsbook.json`,
    filters: [{ name: 'VoiceScribe 整书备份包', extensions: ['vsbook.json', 'json'] }]
  });
  if (canceled || !filePath) return { canceled: true };
  writeFileSync(filePath, JSON.stringify(bundle, null, 2), 'utf8');
  return { canceled: false, filePath, chapterCount: bundle.sessions.length };
}

export async function importBookBackupFromFile(): Promise<{
  canceled: boolean;
  book?: BookProject;
  chapterCount?: number;
}> {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: '导入整书备份包 (.vsbook.json)',
    properties: ['openFile'],
    filters: [{ name: 'VoiceScribe 整书备份包', extensions: ['json'] }]
  });
  if (canceled || filePaths.length === 0) return { canceled: true };

  const raw = readFileSync(filePaths[0], 'utf8');
  const parsed = JSON.parse(raw) as Partial<BookBackupBundle>;
  if (parsed.format !== 'voicescribe-book-backup-v1' || !parsed.book || !Array.isArray(parsed.sessions)) {
    throw new Error('所选文件不是有效的 VoiceScribe 整书备份包');
  }

  const now = Date.now();
  const existingBooks = listBooks();
  const idCollision = existingBooks.some((b) => b.id === parsed.book!.id);
  const targetBookId = idCollision
    ? `book_imp_${now}_${Math.random().toString(36).slice(2, 5)}`
    : parsed.book.id;

  const importedBook: BookProject = normalizeBook({
    ...parsed.book,
    id: targetBookId,
    name: idCollision ? `${parsed.book.name} (导入)` : parsed.book.name,
    updatedAt: now
  });
  saveBook(importedBook);

  let count = 0;
  for (const s of parsed.sessions) {
    const newSessionId = idCollision
      ? `doc_imp_${now}_${count}_${Math.random().toString(36).slice(2, 5)}`
      : s.id;
    saveSession({
      ...s,
      id: newSessionId,
      bookId: targetBookId
    });
    count++;
  }

  return { canceled: false, book: importedBook, chapterCount: count };
}

export async function pickAutoBackupDirectory(): Promise<{ canceled: boolean; dir?: string }> {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: '选择每日自动备份目录（建议选网盘同步目录或另一块磁盘）',
    properties: ['openDirectory', 'createDirectory']
  });
  if (canceled || filePaths.length === 0) return { canceled: true };
  return { canceled: false, dir: filePaths[0] };
}

export function runDailyAutoBackup(): { backupDir: string; bookCount: number } {
  const settings = loadSettings();
  const baseDir =
    settings.autoBackupDir && settings.autoBackupDir.trim()
      ? settings.autoBackupDir.trim()
      : join(getDataRoot(), 'auto-backups');

  const today = new Date().toISOString().slice(0, 10);
  const todayDir = join(baseDir, today);
  if (!existsSync(todayDir)) {
    mkdirSync(todayDir, { recursive: true });
  }

  const books = listBooks();
  let bookCount = 0;
  for (const book of books) {
    try {
      const bundle = buildBookBackupBundle(book.id);
      if (bundle.sessions.length === 0) continue;
      const safeName = (book.name || book.id).replace(/[\\/:*?"<>|]/g, '_');
      writeFileSync(
        join(todayDir, `${safeName}.vsbook.json`),
        JSON.stringify(bundle),
        'utf8'
      );
      bookCount++;
    } catch {
      // skip individual book failure
    }
  }

  // Keep only the latest 14 daily backup folders
  try {
    const folders = readdirSync(baseDir)
      .filter((name) => /^\d{4}-\d{2}-\d{2}$/.test(name))
      .sort();
    while (folders.length > 14) {
      const oldest = folders.shift();
      if (oldest) {
        rmSync(join(baseDir, oldest), { recursive: true, force: true });
      }
    }
  } catch {
    // ignore cleanup errors
  }

  return { backupDir: todayDir, bookCount };
}
