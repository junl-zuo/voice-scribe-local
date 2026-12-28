import { app } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync
} from 'node:fs';
import { basename, join } from 'node:path';
import type {
  BuiltinLlmModelInfo,
  BuiltinLlmStatus,
  DownloadProgressEvent
} from '../types';

const BUILTIN_PORT = 18434;

export interface LlmCatalogItem {
  id: string;
  name: string;
  repo: string;
  fileName: string;
  sizeLabel: string;
  description: string;
}

export const LLM_CATALOG: LlmCatalogItem[] = [
  {
    id: 'qwen2.5-1.5b-q4',
    name: 'Qwen2.5 1.5B Instruct (Q4_K_M)',
    repo: 'Qwen/Qwen2.5-1.5B-Instruct-GGUF',
    fileName: 'qwen2.5-1.5b-instruct-q4_k_m.gguf',
    sizeLabel: '1.1 GB',
    description: '极速低内存，纯 CPU 秒级响应，适合标点与同音错字校对'
  },
  {
    id: 'qwen2.5-3b-q4',
    name: 'Qwen2.5 3B Instruct (Q4_K_M·推荐)',
    repo: 'Qwen/Qwen2.5-3B-Instruct-GGUF',
    fileName: 'qwen2.5-3b-instruct-q4_k_m.gguf',
    sizeLabel: '1.9 GB',
    description: '16GB 笔记本黄金平衡：小说保留成色、人物提取与会议纪要俱佳'
  },
  {
    id: 'qwen2.5-3b-q5',
    name: 'Qwen2.5 3B Instruct (Q5_K_M)',
    repo: 'Qwen/Qwen2.5-3B-Instruct-GGUF',
    fileName: 'qwen2.5-3b-instruct-q5_k_m.gguf',
    sizeLabel: '2.3 GB',
    description: '更高量化精度，中文语感与复杂长句校对更稳'
  }
];

let serverProc: ChildProcess | null = null;
let loadedModelPath: string | null = null;
let startingPromise: Promise<string> | null = null;

export function getLlmModelsDir(): string {
  const dir = join(app.getPath('userData'), 'models', 'llm');
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function resolveLlamaServerBinary(): string | null {
  const candidates: string[] = [];
  if (app.isPackaged) {
    candidates.push(join(process.resourcesPath, 'llama', 'llama-server.exe'));
  } else {
    candidates.push(join(app.getAppPath(), 'resources', 'llama', 'llama-server.exe'));
  }
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return null;
}

export function getBuiltinLlmStatus(): BuiltinLlmStatus {
  const bin = resolveLlamaServerBinary();
  return {
    engineReady: bin !== null,
    binaryPath: bin,
    modelsDir: getLlmModelsDir(),
    serverRunning: Boolean(serverProc && !serverProc.killed),
    loadedModelPath
  };
}

export function listBuiltinLlmModels(): BuiltinLlmModelInfo[] {
  const dir = getLlmModelsDir();
  const knownFiles = new Set(LLM_CATALOG.map((m) => m.fileName));

  const result: BuiltinLlmModelInfo[] = LLM_CATALOG.map((item) => {
    const filePath = join(dir, item.fileName);
    if (existsSync(filePath)) {
      const st = statSync(filePath);
      return {
        ...item,
        installed: true,
        filePath,
        sizeBytes: st.size
      };
    }
    return { ...item, installed: false };
  });

  try {
    for (const entry of readdirSync(dir)) {
      if (entry.toLowerCase().endsWith('.gguf') && !knownFiles.has(entry)) {
        const filePath = join(dir, entry);
        const st = statSync(filePath);
        result.push({
          id: `custom-${entry}`,
          name: basename(entry, '.gguf'),
          repo: 'local',
          fileName: entry,
          sizeLabel: `${(st.size / (1024 * 1024 * 1024)).toFixed(2)} GB`,
          description: '本地自定义 GGUF 模型文件',
          installed: true,
          filePath,
          sizeBytes: st.size
        });
      }
    }
  } catch {
    // ignore
  }

  return result;
}

export async function downloadBuiltinLlmModel(
  modelId: string,
  mirror: 'hf-mirror' | 'huggingface',
  onProgress: (ev: DownloadProgressEvent) => void
): Promise<string> {
  const item = LLM_CATALOG.find((m) => m.id === modelId);
  if (!item) {
    throw new Error(`未知的模型 ID: ${modelId}`);
  }

  const host = mirror === 'hf-mirror' ? 'https://hf-mirror.com' : 'https://huggingface.co';
  const url = `${host}/${item.repo}/resolve/main/${item.fileName}`;
  const dir = getLlmModelsDir();
  const finalPath = join(dir, item.fileName);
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
        if (now - lastEmit > 250) {
          lastEmit = now;
          onProgress({
            modelId,
            percent:
              totalBytes > 0 ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)) : 0,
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

export function stopBuiltinLlmServer(): void {
  if (serverProc && !serverProc.killed) {
    try {
      serverProc.kill();
    } catch {
      // ignore
    }
  }
  serverProc = null;
  loadedModelPath = null;
}

async function waitForServerHealth(timeoutMs = 45_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!serverProc || serverProc.killed || serverProc.exitCode !== null) {
      throw new Error('内置 llama-server 进程启动失败或异常退出');
    }
    try {
      const res = await fetch(`http://127.0.0.1:${BUILTIN_PORT}/health`);
      if (res.ok) {
        return;
      }
    } catch {
      // keep waiting until server finishes loading GGUF weights
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error('等待内置 AI 引擎加载模型超时');
}

export async function ensureBuiltinLlmServer(
  modelPath: string,
  threads = 4
): Promise<string> {
  if (!modelPath || !existsSync(modelPath)) {
    throw new Error('请先在设置中下载或选择一个内置 GGUF 模型');
  }
  const bin = resolveLlamaServerBinary();
  if (!bin) {
    throw new Error('缺少内置 llama-server.exe 引擎，请检查 resources/llama 目录');
  }

  const baseUrl = `http://127.0.0.1:${BUILTIN_PORT}`;

  if (serverProc && !serverProc.killed && serverProc.exitCode === null && loadedModelPath === modelPath) {
    return baseUrl;
  }

  if (startingPromise && loadedModelPath === modelPath) {
    return startingPromise;
  }

  stopBuiltinLlmServer();
  loadedModelPath = modelPath;

  startingPromise = (async () => {
    const args = [
      '-m',
      modelPath,
      '--host',
      '127.0.0.1',
      '--port',
      String(BUILTIN_PORT),
      '-t',
      String(Math.max(1, Math.min(12, threads || 4))),
      '-c',
      '4096'
    ];

    serverProc = spawn(bin, args, {
      windowsHide: true,
      stdio: 'ignore'
    });

    serverProc.on('exit', () => {
      if (loadedModelPath === modelPath) {
        serverProc = null;
        loadedModelPath = null;
      }
    });

    await waitForServerHealth(45_000);
    return baseUrl;
  })();

  try {
    return await startingPromise;
  } catch (err) {
    stopBuiltinLlmServer();
    throw err;
  } finally {
    startingPromise = null;
  }
}
