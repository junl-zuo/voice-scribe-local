import { app } from 'electron';
import { execFile } from 'node:child_process';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import type {
  DownloadProgressEvent,
  LanguageCode,
  TranscribeResult,
  WhisperEngineStatus,
  WhisperModelInfo
} from '../types';

export interface ModelCatalogItem {
  id: string;
  name: string;
  fileName: string;
  sizeLabel: string;
  description: string;
}

export const MODEL_CATALOG: ModelCatalogItem[] = [
  {
    id: 'tiny-q5_1',
    name: 'Whisper Tiny (Q5_1 量化)',
    fileName: 'ggml-tiny-q5_1.bin',
    sizeLabel: '32 MB',
    description: '极速低占用，适合配置有限或快速测试，多语种基础识别'
  },
  {
    id: 'base-q5_1',
    name: 'Whisper Base (Q5_1 量化)',
    fileName: 'ggml-base-q5_1.bin',
    sizeLabel: '60 MB',
    description: '速度与精度均衡，边录边转延迟极低，适合日常记录'
  },
  {
    id: 'small-q5_1',
    name: 'Whisper Small (Q5_1 量化·推荐)',
    fileName: 'ggml-small-q5_1.bin',
    sizeLabel: '190 MB',
    description: '中/英/日/韩综合准确率高，16GB 笔记本 CPU 流畅运行'
  },
  {
    id: 'medium-q5_0',
    name: 'Whisper Medium (Q5_0 量化)',
    fileName: 'ggml-medium-q5_0.bin',
    sizeLabel: '539 MB',
    description: '更高准确率，适合专业术语或多语种混合，CPU 耗时稍长'
  }
];

export function getModelsDir(): string {
  const dir = join(app.getPath('userData'), 'models');
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function resolveWhisperBinary(): string | null {
  const candidates: string[] = [];

  if (app.isPackaged) {
    candidates.push(
      join(process.resourcesPath, 'whisper', 'whisper-cli.exe'),
      join(process.resourcesPath, 'whisper', 'main.exe')
    );
  } else {
    const root = app.getAppPath();
    candidates.push(
      join(root, 'resources', 'whisper', 'whisper-cli.exe'),
      join(root, 'resources', 'whisper', 'main.exe')
    );
  }

  for (const p of candidates) {
    if (existsSync(p)) {
      return p;
    }
  }
  return null;
}

export function getWhisperStatus(): WhisperEngineStatus {
  return {
    ready: resolveWhisperBinary() !== null,
    binaryPath: resolveWhisperBinary(),
    modelsDir: getModelsDir()
  };
}

export function listWhisperModels(): WhisperModelInfo[] {
  const modelsDir = getModelsDir();
  const knownFileNames = new Set(MODEL_CATALOG.map((m) => m.fileName));

  const result: WhisperModelInfo[] = MODEL_CATALOG.map((item) => {
    const filePath = join(modelsDir, item.fileName);
    if (existsSync(filePath)) {
      const st = statSync(filePath);
      return {
        ...item,
        installed: true,
        filePath,
        sizeBytes: st.size
      };
    }
    return {
      ...item,
      installed: false
    };
  });

  // Also include any user-placed custom .bin models in modelsDir
  try {
    for (const entry of readdirSync(modelsDir)) {
      if (entry.toLowerCase().endsWith('.bin') && !knownFileNames.has(entry)) {
        const filePath = join(modelsDir, entry);
        const st = statSync(filePath);
        result.push({
          id: `custom-${entry}`,
          name: basename(entry, '.bin'),
          fileName: entry,
          sizeLabel: `${Math.round(st.size / (1024 * 1024))} MB`,
          description: '本地自定义 GGML 模型文件',
          installed: true,
          filePath,
          sizeBytes: st.size
        });
      }
    }
  } catch {
    // ignore scan errors
  }

  return result;
}

export async function downloadWhisperModel(
  modelId: string,
  mirror: 'hf-mirror' | 'huggingface',
  onProgress: (ev: DownloadProgressEvent) => void
): Promise<string> {
  const item = MODEL_CATALOG.find((m) => m.id === modelId);
  if (!item) {
    throw new Error(`未知的模型 ID: ${modelId}`);
  }

  const host = mirror === 'hf-mirror' ? 'https://hf-mirror.com' : 'https://huggingface.co';
  const url = `${host}/ggerganov/whisper.cpp/resolve/main/${item.fileName}`;
  const modelsDir = getModelsDir();
  const finalPath = join(modelsDir, item.fileName);
  const partPath = `${finalPath}.downloading`;

  onProgress({
    modelId,
    percent: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    status: 'downloading'
  });

  try {
    const res = await fetch(url, {
      redirect: 'follow',
      headers: { 'User-Agent': 'VoiceScribe-Local/1.0' }
    });
    if (!res.ok || !res.body) {
      throw new Error(`下载失败 (${res.status} ${res.statusText})`);
    }

    const totalBytes = Number(res.headers.get('content-length') || 0);
    const out = createWriteStream(partPath);
    const reader = res.body.getReader();
    let downloadedBytes = 0;
    let lastEmit = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        out.write(Buffer.from(value));
        downloadedBytes += value.byteLength;
        const now = Date.now();
        if (now - lastEmit > 200) {
          lastEmit = now;
          onProgress({
            modelId,
            percent: totalBytes > 0 ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)) : 0,
            downloadedBytes,
            totalBytes,
            status: 'downloading'
          });
        }
      }
    }

    await new Promise<void>((resolve, reject) => {
      out.end(() => resolve());
      out.on('error', reject);
    });

    if (existsSync(finalPath)) {
      rmSync(finalPath, { force: true });
    }
    renameSync(partPath, finalPath);

    onProgress({
      modelId,
      percent: 100,
      downloadedBytes,
      totalBytes: totalBytes || downloadedBytes,
      status: 'done'
    });

    return finalPath;
  } catch (err) {
    rmSync(partPath, { force: true });
    const message = err instanceof Error ? err.message : String(err);
    onProgress({
      modelId,
      percent: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      status: 'error',
      error: message
    });
    throw err;
  }
}

function cleanWhisperOutput(raw: string): string {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    // Filter common whisper.cpp diagnostic or bracketed non-speech lines
    .filter((line) => !/^\[?(BLANK_AUDIO|MUSIC|SILENCE|APPLAUSE|NOISE|INAUDIBLE)\]?$/i.test(line))
    .filter((line) => !/^\(music\)|^\(silence\)|^♪+$/i.test(line));

  return lines.join(' ').replace(/\s+/g, ' ').trim();
}

export async function transcribeAudioFile(params: {
  filePath: string;
  modelPath: string;
  language: LanguageCode;
  threads: number;
  initialPrompt?: string;
}): Promise<TranscribeResult> {
  const binary = resolveWhisperBinary();
  if (!binary) {
    throw new Error('未找到 whisper-cli.exe 引擎，请检查 resources/whisper 目录');
  }
  if (!params.modelPath || !existsSync(params.modelPath)) {
    throw new Error('请先在左侧选择或下载一个 Whisper 语音模型 (.bin)');
  }
  if (!params.filePath || !existsSync(params.filePath)) {
    throw new Error('所选音频文件不存在');
  }

  const startedAt = Date.now();
  const args = [
    '-m',
    params.modelPath,
    '-f',
    params.filePath,
    '-l',
    params.language || 'auto',
    '-t',
    String(Math.max(1, Math.min(16, params.threads || 4))),
    '-nt',
    '-np'
  ];

  const promptParts: string[] = [];
  if (params.language === 'zh') {
    promptParts.push('以下是普通话的句子，使用简体中文和标准标点。');
  }
  if (params.initialPrompt && params.initialPrompt.trim()) {
    promptParts.push(params.initialPrompt.trim());
  }
  if (promptParts.length > 0) {
    args.push('--prompt', promptParts.join(' '));
  }

  const stdout = await new Promise<string>((resolve, reject) => {
    execFile(
      binary,
      args,
      {
        windowsHide: true,
        maxBuffer: 50 * 1024 * 1024,
        timeout: 600_000,
        encoding: 'utf8'
      },
      (error, out, stderr) => {
        if (error) {
          reject(new Error(stderr?.trim() || error.message));
          return;
        }
        resolve(out || '');
      }
    );
  });

  return {
    text: cleanWhisperOutput(stdout),
    elapsedMs: Date.now() - startedAt
  };
}

export async function transcribeWavBuffer(params: {
  wavBytes: Uint8Array;
  modelPath: string;
  language: LanguageCode;
  threads: number;
  initialPrompt?: string;
}): Promise<TranscribeResult> {
  const tempFile = join(tmpdir(), `voicescribe-${Date.now()}-${Math.random().toString(36).slice(2)}.wav`);
  writeFileSync(tempFile, Buffer.from(params.wavBytes));

  try {
    return await transcribeAudioFile({
      filePath: tempFile,
      modelPath: params.modelPath,
      language: params.language,
      threads: params.threads,
      initialPrompt: params.initialPrompt
    });
  } finally {
    rmSync(tempFile, { force: true });
  }
}
