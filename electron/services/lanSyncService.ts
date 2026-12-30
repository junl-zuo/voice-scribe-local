import http from 'node:http';
import os from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { URL } from 'node:url';
import {
  getStoragePaths,
  listBooks,
  listSessions,
  loadSession,
  saveBook,
  saveSession
} from './storageService';
import type { BookProject, SessionDocument } from '../types';

export interface LanSyncStatus {
  running: boolean;
  port: number;
  pin: string;
  deviceName: string;
  urls: Array<{ url: string; label: string }>;
  logs: Array<{ time: number; message: string }>;
}

const DEFAULT_PORT = 43210;
let server: http.Server | null = null;
let currentPort = DEFAULT_PORT;
let currentPin = generatePin();
let logs: Array<{ time: number; message: string }> = [];
let onDataChangedCallback: (() => void) | null = null;

function generatePin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function addLog(message: string) {
  logs = [{ time: Date.now(), message }, ...logs].slice(0, 30);
}

function shortHash(input: string, len = 12): string {
  return createHash('sha1').update(input, 'utf8').digest('hex').slice(0, len);
}

/**
 * Guarantee an ID is filesystem-safe (matches storageService.getSessionFilePath's
 * [a-zA-Z0-9_-] rule) while preserving already-valid IDs verbatim and mapping
 * any non-ASCII/special-char IDs deterministically so repeated syncs never collide.
 */
function sanitizeSyncId(rawId: string | undefined, prefix: string): string {
  const trimmed = String(rawId || '').trim();
  if (!trimmed) {
    return `${prefix}_${randomUUID().slice(0, 8)}`;
  }
  if (/^[a-zA-Z0-9_-]{1,96}$/.test(trimmed)) {
    return trimmed;
  }
  return `${prefix}_${shortHash(trimmed, 12)}`;
}

function resolveVolumeId(book: BookProject, requestedVolumeId?: string): string {
  const volumes = Array.isArray(book.volumes) ? book.volumes : [];
  if (requestedVolumeId && volumes.some((v) => v.id === requestedVolumeId)) {
    return requestedVolumeId;
  }
  return volumes[0]?.id || `vol_${book.id}_1`;
}

function getNextChapterOrder(bookId: string): number {
  const existing = listSessions().filter((s) => (s.bookId || 'book_default') === bookId);
  let maxOrder = 0;
  for (const s of existing) {
    if (typeof s.order === 'number' && Number.isFinite(s.order) && s.order > maxOrder) {
      maxOrder = s.order;
    }
  }
  return Math.max(maxOrder, existing.length) + 1;
}

function findOrCreateTargetBook(params: {
  bookId?: string;
  bookName?: string;
  fallbackName: string;
}): BookProject {
  const books = listBooks();
  const rawBookId = String(params.bookId || '').trim();
  const safeBookId = rawBookId ? sanitizeSyncId(rawBookId, 'book') : '';
  const trimmedName = String(params.bookName || '').trim();

  let targetBook =
    (rawBookId && books.find((b) => b.id === rawBookId)) ||
    (safeBookId && books.find((b) => b.id === safeBookId)) ||
    (trimmedName ? books.find((b) => b.name.trim() === trimmedName) : undefined);

  if (!targetBook) {
    const now = Date.now();
    const id = safeBookId || `book_${randomUUID().slice(0, 8)}`;
    targetBook = {
      id,
      scenarioId: 'novel',
      name: trimmedName || params.fallbackName,
      createdAt: now,
      updatedAt: now,
      volumes: [
        {
          id: `vol_${id}_1`,
          name: '第一篇 · 正文',
          createdAt: now
        }
      ],
      storyBible: {
        glossary: '',
        outline: '',
        characters: [],
        worldEntries: [],
        plotEvents: [],
        foreshadows: [],
        autoExtract: false
      }
    };
    saveBook(targetBook);
  }

  return targetBook;
}

/**
 * Resolve a chapter session ID scoped to targetBook.id:
 * If the sanitized ID already belongs to a DIFFERENT book, derive a deterministic
 * book-scoped ID so two books can never cross-contaminate chapters.
 */
function resolveBookScopedSession(
  targetBookId: string,
  rawSessionId: string | undefined
): { sessionId: string; existing: SessionDocument | null } {
  const baseId = sanitizeSyncId(rawSessionId, 'ld_chap');
  const candidate = loadSession(baseId);
  if (!candidate) {
    return { sessionId: baseId, existing: null };
  }
  if ((candidate.bookId || 'book_default') === targetBookId) {
    return { sessionId: candidate.id, existing: candidate };
  }
  const scopedId = `ld_chap_${shortHash(`${targetBookId}:${baseId}`, 12)}`;
  const scopedExisting = loadSession(scopedId);
  if (scopedExisting && (scopedExisting.bookId || 'book_default') === targetBookId) {
    return { sessionId: scopedExisting.id, existing: scopedExisting };
  }
  return { sessionId: scopedId, existing: null };
}

function collectLanUrls(port: number): Array<{ url: string; label: string }> {
  const interfaces = os.networkInterfaces();
  const urls: Array<{ url: string; label: string }> = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family !== 'IPv4' || iface.internal) continue;
      const ip = iface.address;
      const isTailscale = ip.startsWith('100.') || /tailscale/i.test(name);
      urls.push({
        url: `http://${ip}:${port}`,
        label: isTailscale ? 'Tailscale 跨网直连' : `局域网 Wi-Fi (${name})`
      });
    }
  }
  if (urls.length === 0) {
    urls.push({ url: `http://127.0.0.1:${port}`, label: '本机地址' });
  }
  return urls;
}

function setCors(res: http.ServerResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Ling-Pin');
}

function readJsonBody<T>(req: http.IncomingMessage, maxBytes = 40 * 1024 * 1024): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total <= maxBytes) chunks.push(chunk);
    });
    req.on('end', () => {
      if (total > maxBytes) {
        reject(new Error('请求体过大（上限 40MB）'));
        return;
      }
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(text) as T);
      } catch {
        reject(new Error('无效的 JSON 请求体'));
      }
    });
    req.on('error', reject);
  });
}

export function setLanSyncDataChangedHandler(cb: () => void) {
  onDataChangedCallback = cb;
}

export function getLanSyncStatus(): LanSyncStatus {
  return {
    running: server !== null,
    port: currentPort,
    pin: currentPin,
    deviceName: os.hostname(),
    urls: collectLanUrls(currentPort),
    logs
  };
}

export function regenerateLanSyncPin(): LanSyncStatus {
  currentPin = generatePin();
  addLog(`已刷新 4 位配对码：${currentPin}`);
  return getLanSyncStatus();
}

export async function startLanSyncServer(port = DEFAULT_PORT): Promise<LanSyncStatus> {
  if (server) return getLanSyncStatus();
  currentPort = port;

  server = http.createServer(async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    // Verify 4-digit pairing PIN on every API call
    const providedPin = String(req.headers['x-ling-pin'] || parsedUrl.searchParams.get('pin') || '').trim();
    if (providedPin !== currentPin) {
      res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: '配对码错误，请核对电脑灵笔上的 4 位配对码' }));
      return;
    }

    try {
      if (pathname === '/api/lingsync/ping' && req.method === 'GET') {
        const books = listBooks();
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify({
            ok: true,
            app: 'LingBi',
            version: '1.0',
            deviceName: os.hostname(),
            bookCount: books.length
          })
        );
        return;
      }

      if (pathname === '/api/lingsync/books' && req.method === 'GET') {
        const books = listBooks();
        const sessions = listSessions();
        const list = books.map((b) => {
          const bookSessions = sessions.filter((s) => (s.bookId || 'book_default') === b.id);
          const charCount = bookSessions.reduce((sum, s) => sum + (s.charCount || 0), 0);
          return {
            id: b.id,
            name: b.name,
            scenarioId: b.scenarioId,
            volumeCount: (b.volumes || []).length,
            chapterCount: bookSessions.length,
            charCount,
            updatedAt: b.updatedAt
          };
        });
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ books: list }));
        return;
      }

      if (pathname.startsWith('/api/lingsync/books/') && req.method === 'GET') {
        const bookId = decodeURIComponent(pathname.replace('/api/lingsync/books/', ''));
        const book = listBooks().find((b) => b.id === bookId);
        if (!book) {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: '未找到指定书本' }));
          return;
        }
        const summaries = listSessions()
          .filter((s) => (s.bookId || 'book_default') === book.id)
          .sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));
        const defaultVolId = resolveVolumeId(book);
        const sessions: SessionDocument[] = [];
        for (const s of summaries) {
          const full = loadSession(s.id);
          if (full) {
            // Strictly strip PC-only audioFilePath so audio NEVER transfers back to phone
            sessions.push({
              ...full,
              bookId: book.id,
              volumeId: resolveVolumeId(book, full.volumeId) || defaultVolId,
              segments: (full.segments || []).map(({ audioFilePath: _drop, ...seg }) => seg)
            });
          }
        }
        const bundle = {
          format: 'voicescribe-book-backup-v1' as const,
          exportedAt: Date.now(),
          book,
          sessions
        };
        addLog(`灵读拉取了《${book.name}》（${sessions.length} 章）`);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(bundle));
        return;
      }

      if (pathname === '/api/lingsync/push-notes' && req.method === 'POST') {
        const body = await readJsonBody<{
          bookId?: string;
          bookName: string;
          highlights: Array<{ text: string; note: string; chapterTitle?: string }>;
          bookmarks?: Array<{ title: string; excerpt?: string }>;
        }>(req);

        const books = listBooks();
        const rawBookId = String(body.bookId || '').trim();
        const safeBookId = rawBookId ? sanitizeSyncId(rawBookId, 'book') : '';
        const trimmedName = String(body.bookName || '').trim();
        const targetBook =
          (rawBookId && books.find((b) => b.id === rawBookId)) ||
          (safeBookId && books.find((b) => b.id === safeBookId)) ||
          (trimmedName ? books.find((b) => b.name.trim() === trimmedName) : undefined);

        if (!targetBook) {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(
            JSON.stringify({
              error: `灵笔中未找到对应书本（${trimmedName || rawBookId || '未知书本'}），已拦截以防误写入其他作品`
            })
          );
          return;
        }

        // 1. Append highlights into storyBible.foreshadows with deterministic ID deduplication
        const existingForeshadows = targetBook.storyBible?.foreshadows || [];
        const existingForeshadowIds = new Set(existingForeshadows.map((f) => f.id));
        const now = Date.now();
        const newItems = (body.highlights || [])
          .map((hl, idx) => {
            const chapterPart = (hl.chapterTitle || '').trim();
            const textPart = String(hl.text || '').trim();
            const notePart = String(hl.note || '').trim();
            const detId = `ld_hl_${shortHash(`${targetBook.id}|${chapterPart}|${textPart}|${notePart}`, 10)}`;
            return {
              id: detId,
              createdAt: now + idx,
              text: `[灵读批注${chapterPart ? `·${chapterPart}` : ''}] 「${textPart.slice(0, 40)}」→ ${notePart || '待润色'}`,
              resolved: false
            };
          })
          .filter((item) => !existingForeshadowIds.has(item.id));

        if (newItems.length > 0) {
          const updatedBook: BookProject = {
            ...targetBook,
            updatedAt: now,
            storyBible: {
              glossary: targetBook.storyBible?.glossary || '',
              outline: targetBook.storyBible?.outline || '',
              characters: targetBook.storyBible?.characters || [],
              worldEntries: targetBook.storyBible?.worldEntries || [],
              plotEvents: targetBook.storyBible?.plotEvents || [],
              autoExtract: targetBook.storyBible?.autoExtract ?? false,
              foreshadows: [...newItems, ...existingForeshadows]
            }
          };
          saveBook(updatedBook);
        }

        // 2. Also create/update a readable revision chapter in the book (deduped by content hash)
        const lines: string[] = [];
        (body.highlights || []).forEach((hl, i) => {
          lines.push(`${i + 1}. ${hl.chapterTitle ? `【${hl.chapterTitle}】` : ''}`);
          lines.push(`   原文：「${hl.text}」`);
          lines.push(`   批注：${hl.note || '（高亮标记，待核对）'}`);
          lines.push('');
        });
        if (body.bookmarks && body.bookmarks.length > 0) {
          lines.push('—— 书签定位 ——');
          body.bookmarks.forEach((bm, i) => {
            lines.push(`${i + 1}. ${bm.title}${bm.excerpt ? `：${bm.excerpt}` : ''}`);
          });
        }

        const bodyContent = lines.join('\n').trim();
        if (bodyContent) {
          const noteSessionId = `ld_note_${shortHash(`${targetBook.id}|${bodyContent}`, 10)}`;
          const existingNote = loadSession(noteSessionId);
          if (!existingNote || (existingNote.bookId || 'book_default') !== targetBook.id) {
            const noteSession: SessionDocument = {
              id: noteSessionId,
              bookId: targetBook.id,
              volumeId: resolveVolumeId(targetBook),
              title: `灵读批注-${new Date(now).toISOString().slice(5, 16).replace('T', ' ')}`,
              createdAt: now,
              updatedAt: now,
              language: 'zh',
              scenarioId: targetBook.scenarioId,
              segments: [],
              fullText: `【灵读看稿批注回传 · ${new Date(now).toLocaleString('zh-CN')}】\n\n${bodyContent}`,
              isManuallyEdited: true,
              chapterStatus: 'draft',
              order: getNextChapterOrder(targetBook.id)
            };
            saveSession(noteSession);
          }
        }

        addLog(
          `收到灵读回传批注 → 《${targetBook.name}》（新增 ${newItems.length} 条，去重 ${(body.highlights || []).length - newItems.length} 条）`
        );
        onDataChangedCallback?.();

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify({
            ok: true,
            bookId: targetBook.id,
            bookName: targetBook.name,
            importedCount: newItems.length
          })
        );
        return;
      }

      if (pathname === '/api/lingsync/sync-creator-chapters' && req.method === 'POST') {
        const body = await readJsonBody<{
          bookId?: string;
          bookName: string;
          chapters: Array<{
            sessionId: string;
            volumeId?: string;
            title: string;
            mode: 'created' | 'continued';
            rawSegments?: Array<{
              id: string;
              text: string;
              audioBase64?: string;
              audioMimeType?: string;
            }>;
            rawParagraphs?: string[];
          }>;
          bibleUpdates?: {
            characters?: Array<{
              id: string;
              name: string;
              role?: 'protagonist' | 'major' | 'supporting';
              relationToProtagonist?: string;
              traits?: string;
              notes?: string;
            }>;
            worldEntries?: Array<{
              id: string;
              name: string;
              category?: 'place' | 'faction' | 'item' | 'system';
              description?: string;
            }>;
            foreshadows?: Array<{
              id: string;
              text: string;
              resolved?: boolean;
            }>;
          };
        }>(req, 100 * 1024 * 1024);

        const now = Date.now();
        const targetBook = findOrCreateTargetBook({
          bookId: body.bookId,
          bookName: body.bookName,
          fallbackName: '灵读创作新书'
        });

        let createdCount = 0;
        let continuedCount = 0;
        let totalSegments = 0;
        let savedAudioCount = 0;
        const syncedChapters: Array<{ sessionId: string; title: string; addedSegments: number }> = [];

        const saveAudioAttachment = (
          bookId: string,
          sessionId: string,
          segId: string,
          audioBase64?: string,
          mimeType?: string
        ): string | null => {
          if (!audioBase64) return null;
          try {
            const { dataDir } = getStoragePaths();
            const safeBook = sanitizeSyncId(bookId, 'book');
            const safeSess = sanitizeSyncId(sessionId, 'ld_chap');
            const safeSeg = sanitizeSyncId(segId, 'ld_seg');
            const audioDir = join(dataDir, 'lingdu-audio', safeBook, safeSess);
            mkdirSync(audioDir, { recursive: true });
            const ext = mimeType?.includes('mp4') || mimeType?.includes('m4a')
              ? 'm4a'
              : mimeType?.includes('ogg')
              ? 'ogg'
              : mimeType?.includes('wav')
              ? 'wav'
              : 'webm';
            const filePath = join(audioDir, `${safeSeg}.${ext}`);
            writeFileSync(filePath, Buffer.from(audioBase64, 'base64'));
            savedAudioCount++;
            return filePath;
          } catch {
            return null;
          }
        };

        for (const item of body.chapters || []) {
          // Resolve book-scoped stable sessionId first so segment IDs and cross-book isolation are deterministic
          const { sessionId: stableSessionId, existing } = resolveBookScopedSession(
            targetBook.id,
            item.sessionId
          );

          const rawList =
            item.rawSegments && item.rawSegments.length > 0
              ? item.rawSegments
              : (item.rawParagraphs || []).map((text) => ({
                  id: '',
                  text,
                  audioBase64: undefined,
                  audioMimeType: undefined
                }));

          const incomingSegments = rawList
            .map((s, idx) => {
              const text = String(s.text || '').trim();
              const rawSegId = String(s.id || '').trim();
              const detSegId = rawSegId
                ? sanitizeSyncId(rawSegId, 'ld_seg')
                : `ld_seg_${shortHash(`${stableSessionId}:${idx}:${text}:${s.audioBase64 ? s.audioBase64.slice(0, 32) : ''}`, 10)}`;
              return {
                id: detSegId,
                text,
                audioBase64: s.audioBase64,
                audioMimeType: s.audioMimeType
              };
            })
            .filter((s) => s.text.length > 0 || Boolean(s.audioBase64));

          if (incomingSegments.length === 0) continue;

          if (existing) {
            const existingSegIds = new Set(existing.segments.map((s) => s.id));
            const deduped = incomingSegments.filter((s) => !existingSegIds.has(s.id));
            if (deduped.length === 0) {
              syncedChapters.push({ sessionId: existing.id, title: existing.title, addedSegments: 0 });
              continue;
            }
            const tag = item.mode === 'created' ? '【灵读新建】' : '【灵读续写】';
            const baseIdx = existing.segments.length;
            const appended = deduped.map((s, i) => {
              const segId = s.id;
              const audioPath = saveAudioAttachment(
                targetBook.id,
                existing.id,
                segId,
                s.audioBase64,
                s.audioMimeType
              );
              const bodyText = s.text || '（附带灵读语音录音，可在音频目录导入 Whisper 转写）';
              const audioNote = audioPath ? ` [录音已存]` : '';
              return {
                id: segId,
                index: baseIdx + i + 1,
                createdAt: now + i,
                durationMs: 0,
                rawText: `${tag}${bodyText}${audioNote}`,
                polishedText: '',
                status: 'raw-only' as const,
                ...(audioPath ? { audioFilePath: audioPath } : {})
              };
            });
            saveSession({
              ...existing,
              bookId: targetBook.id,
              volumeId: resolveVolumeId(targetBook, existing.volumeId || item.volumeId),
              updatedAt: now,
              segments: [...existing.segments, ...appended]
            });
            continuedCount++;
            totalSegments += appended.length;
            syncedChapters.push({
              sessionId: existing.id,
              title: existing.title,
              addedSegments: appended.length
            });
          } else {
            // Preserve the book-scoped stableSessionId so future syncs always map to this exact chapter!
            const nextOrder = getNextChapterOrder(targetBook.id);
            const cleanTitle = (item.title || `第${nextOrder}章`).trim();
            const taggedTitle = cleanTitle.includes('灵读') ? cleanTitle : `${cleanTitle} [灵读新建]`;
            const segments = incomingSegments.map((s, i) => {
              const segId = s.id;
              const audioPath = saveAudioAttachment(
                targetBook.id,
                stableSessionId,
                segId,
                s.audioBase64,
                s.audioMimeType
              );
              const bodyText = s.text || '（附带灵读语音录音，可在音频目录导入 Whisper 转写）';
              const audioNote = audioPath ? ` [录音已存]` : '';
              return {
                id: segId,
                index: i + 1,
                createdAt: now + i,
                durationMs: 0,
                rawText: `【灵读新建】${bodyText}${audioNote}`,
                polishedText: '',
                status: 'raw-only' as const,
                ...(audioPath ? { audioFilePath: audioPath } : {})
              };
            });
            const newSession: SessionDocument = {
              id: stableSessionId,
              bookId: targetBook.id,
              volumeId: resolveVolumeId(targetBook, item.volumeId),
              title: taggedTitle,
              createdAt: now,
              updatedAt: now,
              language: 'zh',
              scenarioId: targetBook.scenarioId,
              segments,
              fullText: '',
              isManuallyEdited: false,
              chapterStatus: 'draft',
              order: nextOrder
            };
            saveSession(newSession);
            createdCount++;
            totalSegments += segments.length;
            syncedChapters.push({
              sessionId: newSession.id,
              title: newSession.title,
              addedSegments: segments.length
            });
          }
        }

        // Idempotently merge StoryBible additions from LingDu by unique ID
        let addedBibleCount = 0;
        if (body.bibleUpdates) {
          const curBible = targetBook.storyBible || {
            glossary: '',
            outline: '',
            characters: [],
            worldEntries: [],
            plotEvents: [],
            foreshadows: [],
            autoExtract: false
          };
          const charIds = new Set((curBible.characters || []).map((c) => c.id));
          const newChars = (body.bibleUpdates.characters || [])
            .filter((c) => c.name?.trim() && !charIds.has(c.id))
            .map((c) => ({
              id: c.id || `ld_ch_${randomUUID().slice(0, 8)}`,
              name: c.name.trim(),
              role: c.role || 'supporting',
              relationToProtagonist: c.relationToProtagonist || '',
              aliases: '',
              traits: c.traits || '',
              notes: c.notes || ''
            }));

          const weIds = new Set((curBible.worldEntries || []).map((w) => w.id));
          const newWorld = (body.bibleUpdates.worldEntries || [])
            .filter((w) => w.name?.trim() && !weIds.has(w.id))
            .map((w) => ({
              id: w.id || `ld_we_${randomUUID().slice(0, 8)}`,
              name: w.name.trim(),
              category: w.category || 'place',
              description: w.description || ''
            }));

          const fsIds = new Set((curBible.foreshadows || []).map((f) => f.id));
          const newForeshadows = (body.bibleUpdates.foreshadows || [])
            .filter((f) => f.text?.trim() && !fsIds.has(f.id))
            .map((f) => ({
              id: f.id || `ld_fs_${randomUUID().slice(0, 8)}`,
              createdAt: now,
              text: f.text.trim(),
              resolved: Boolean(f.resolved)
            }));

          addedBibleCount = newChars.length + newWorld.length + newForeshadows.length;
          if (addedBibleCount > 0) {
            saveBook({
              ...targetBook,
              updatedAt: now,
              storyBible: {
                ...curBible,
                characters: [...(curBible.characters || []), ...newChars],
                worldEntries: [...(curBible.worldEntries || []), ...newWorld],
                foreshadows: [...newForeshadows, ...(curBible.foreshadows || [])]
              }
            });
          }
        }

        addLog(
          `收到灵读回传《${targetBook.name}》：新建 ${createdCount} 章、续写 ${continuedCount} 章（${totalSegments} 段原文${savedAudioCount > 0 ? `，${savedAudioCount} 条录音` : ''}${addedBibleCount > 0 ? `，${addedBibleCount} 条设定` : ''}）`
        );
        onDataChangedCallback?.();

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify({
            ok: true,
            bookId: targetBook.id,
            bookName: targetBook.name,
            createdCount,
            continuedCount,
            totalSegments,
            savedAudioCount,
            addedBibleCount,
            syncedChapters
          })
        );
        return;
      }

      if (pathname === '/api/lingsync/push-raw-chapter' && req.method === 'POST') {
        const body = await readJsonBody<{
          bookId?: string;
          bookName: string;
          sessionId?: string;
          volumeId?: string;
          chapterTitle: string;
          paragraphs: string[];
        }>(req);

        const paragraphs = (body.paragraphs || []).map((p) => String(p || '').trim()).filter(Boolean);
        if (paragraphs.length === 0) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: '口述原文内容为空' }));
          return;
        }

        const now = Date.now();
        const targetBook = findOrCreateTargetBook({
          bookId: body.bookId,
          bookName: body.bookName,
          fallbackName: '灵读口述新书'
        });

        const nextOrder = getNextChapterOrder(targetBook.id);
        const chapterTitle = (body.chapterTitle || `第${nextOrder}章 灵读口述`).trim();
        const { sessionId: stableSessionId, existing } = body.sessionId
          ? resolveBookScopedSession(targetBook.id, body.sessionId)
          : { sessionId: `session_${randomUUID().slice(0, 8)}`, existing: null };

        // Strictly store as raw-only voice transcript segments (NOT polished fullText!)
        const incomingSegments = paragraphs.map((rawText, idx) => ({
          id: `ld_raw_${shortHash(`${stableSessionId}:${idx}:${rawText}`, 10)}`,
          rawText
        }));

        let addedCount = 0;
        if (existing) {
          const existingSegIds = new Set(existing.segments.map((s) => s.id));
          const deduped = incomingSegments.filter((s) => !existingSegIds.has(s.id));
          const baseIdx = existing.segments.length;
          const appended = deduped.map((s, idx) => ({
            id: s.id,
            index: baseIdx + idx + 1,
            createdAt: now + idx,
            durationMs: 0,
            rawText: s.rawText,
            polishedText: '',
            status: 'raw-only' as const
          }));
          if (appended.length > 0) {
            saveSession({
              ...existing,
              bookId: targetBook.id,
              volumeId: resolveVolumeId(targetBook, existing.volumeId || body.volumeId),
              updatedAt: now,
              segments: [...existing.segments, ...appended]
            });
          }
          addedCount = appended.length;
        } else {
          const segments = incomingSegments.map((s, idx) => ({
            id: s.id,
            index: idx + 1,
            createdAt: now + idx,
            durationMs: 0,
            rawText: s.rawText,
            polishedText: '',
            status: 'raw-only' as const
          }));
          const newSession: SessionDocument = {
            id: stableSessionId,
            bookId: targetBook.id,
            volumeId: resolveVolumeId(targetBook, body.volumeId),
            title: chapterTitle,
            createdAt: now,
            updatedAt: now,
            language: 'zh',
            scenarioId: targetBook.scenarioId,
            segments,
            fullText: '',
            isManuallyEdited: false,
            chapterStatus: 'draft',
            order: nextOrder
          };
          saveSession(newSession);
          addedCount = segments.length;
        }

        addLog(
          `收到灵读口述原文《${targetBook.name} · ${chapterTitle}》（新增 ${addedCount} 段待 AI 校对）`
        );
        onDataChangedCallback?.();

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify({
            ok: true,
            bookId: targetBook.id,
            bookName: targetBook.name,
            sessionId: stableSessionId,
            chapterTitle,
            segmentCount: addedCount
          })
        );
        return;
      }

      if (pathname === '/api/lingsync/push-book' && req.method === 'POST') {
        const body = await readJsonBody<{
          bookId?: string;
          title: string;
          content: string;
        }>(req);

        const title = (body.title || '灵读传入文档').trim();
        const content = String(body.content || '').trim();
        if (!content) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: '文档正文为空' }));
          return;
        }

        const now = Date.now();
        const newBookId = body.bookId
          ? sanitizeSyncId(body.bookId, 'book')
          : `book_${randomUUID().slice(0, 8)}`;
        const defaultVolId = `vol_${newBookId}_1`;
        const newBook: BookProject = {
          id: newBookId,
          scenarioId: 'novel',
          name: title,
          createdAt: now,
          updatedAt: now,
          volumes: [
            {
              id: defaultVolId,
              name: '第一篇 · 正文',
              createdAt: now
            }
          ],
          storyBible: {
            glossary: '',
            outline: '',
            characters: [],
            worldEntries: [],
            plotEvents: [],
            foreshadows: [],
            autoExtract: false
          }
        };
        saveBook(newBook);

        const newSession: SessionDocument = {
          id: `session_${randomUUID().slice(0, 8)}`,
          bookId: newBook.id,
          volumeId: defaultVolId,
          title: '第1章 正文',
          createdAt: now,
          updatedAt: now,
          language: 'zh',
          scenarioId: 'novel',
          segments: [],
          fullText: content,
          isManuallyEdited: true,
          chapterStatus: 'draft',
          order: 1
        };
        saveSession(newSession);

        addLog(`收到灵读推送的新书《${title}》`);
        onDataChangedCallback?.();

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify({
            ok: true,
            bookId: newBook.id,
            bookName: title,
            sessionId: newSession.id
          })
        );
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Not found' }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
    }
  });

  await new Promise<void>((resolve, reject) => {
    server!.once('error', (err) => {
      server = null;
      reject(err);
    });
    server!.listen(currentPort, '0.0.0.0', () => {
      addLog(`灵读直连互传服务已启动（端口 ${currentPort}，配对码 ${currentPin}）`);
      resolve();
    });
  });

  return getLanSyncStatus();
}

export function stopLanSyncServer(): LanSyncStatus {
  if (server) {
    server.close();
    server = null;
    addLog('灵读直连互传服务已关闭');
  }
  return getLanSyncStatus();
}
