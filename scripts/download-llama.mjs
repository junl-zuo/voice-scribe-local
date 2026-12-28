import { createWriteStream, existsSync, mkdirSync, readdirSync, copyFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { execFileSync } from 'node:child_process';

const targetDir = resolve('resources/llama');
const STABLE_TAG = 'b4600';
const ASSET_NAME = `llama-${STABLE_TAG}-bin-win-avx2-x64.zip`;
const DOWNLOAD_URL = `https://github.com/ggml-org/llama.cpp/releases/download/${STABLE_TAG}/${ASSET_NAME}`;

async function main() {
  rmSync(targetDir, { recursive: true, force: true });
  mkdirSync(targetDir, { recursive: true });

  console.log(`[download-llama] Downloading stable ${ASSET_NAME}...`);
  const tmpDir = resolve('resources/.llama-tmp');
  rmSync(tmpDir, { recursive: true, force: true });
  mkdirSync(tmpDir, { recursive: true });
  const zipPath = join(tmpDir, ASSET_NAME);

  const dlRes = await fetch(DOWNLOAD_URL, {
    redirect: 'follow',
    headers: { 'User-Agent': 'VoiceScribe-Local-Setup' }
  });
  if (!dlRes.ok || !dlRes.body) {
    throw new Error(`Failed downloading ${DOWNLOAD_URL}: ${dlRes.status}`);
  }

  await pipeline(dlRes.body, createWriteStream(zipPath));
  console.log('[download-llama] Extracting archive...');

  const extractDir = join(tmpDir, 'extracted');
  mkdirSync(extractDir, { recursive: true });
  execFileSync('powershell', [
    '-NoProfile',
    '-Command',
    `Expand-Archive -Path "${zipPath}" -DestinationPath "${extractDir}" -Force`
  ]);

  const copied = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(exe|dll)$/i.test(entry.name)) {
        const lower = entry.name.toLowerCase();
        if (lower.endsWith('.dll') || lower === 'llama-server.exe') {
          copyFileSync(full, join(targetDir, entry.name));
          copied.push(entry.name);
        }
      }
    }
  }
  walk(extractDir);
  rmSync(tmpDir, { recursive: true, force: true });

  if (!existsSync(join(targetDir, 'llama-server.exe'))) {
    throw new Error('Archive extracted but llama-server.exe was not found');
  }
  console.log(`[download-llama] Installed ${copied.length} files to ${targetDir}: ${copied.join(', ')}`);
}

main().catch((err) => {
  console.error('[download-llama] Error:', err.message);
  process.exit(1);
});
