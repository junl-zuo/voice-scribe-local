import { createWriteStream, existsSync, mkdirSync, readdirSync, copyFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { execFileSync } from 'node:child_process';

const targetDir = resolve('resources/whisper');
mkdirSync(targetDir, { recursive: true });

const releaseApi = 'https://api.github.com/repos/ggml-org/whisper.cpp/releases?per_page=15';

async function main() {
  console.log('[download-whisper] Querying recent whisper.cpp releases...');
  const res = await fetch(releaseApi, {
    headers: { 'User-Agent': 'VoiceScribe-Local-Setup' }
  });
  if (!res.ok) {
    throw new Error(`GitHub API returned ${res.status}: ${res.statusText}`);
  }
  const releases = await res.json();
  let release = null;
  let asset = null;

  for (const r of Array.isArray(releases) ? releases : []) {
    const assets = Array.isArray(r.assets) ? r.assets : [];
    const found =
      assets.find((a) => /^whisper-bin-x64\.zip$/i.test(a.name)) ||
      assets.find((a) => /whisper-bin-x64/i.test(a.name) && a.name.endsWith('.zip') && !/cublas|cuda|blas/i.test(a.name));
    if (found) {
      release = r;
      asset = found;
      break;
    }
  }

  if (!asset || !release) {
    throw new Error('Could not find Windows x64 zip asset in recent whisper.cpp releases');
  }

  console.log(`[download-whisper] Found ${asset.name} (${release.tag_name})`);
  const tmpDir = resolve('resources/.whisper-tmp');
  rmSync(tmpDir, { recursive: true, force: true });
  mkdirSync(tmpDir, { recursive: true });
  const zipPath = join(tmpDir, asset.name);

  const dlRes = await fetch(asset.browser_download_url, {
    headers: { 'User-Agent': 'VoiceScribe-Local-Setup' }
  });
  if (!dlRes.ok || !dlRes.body) {
    throw new Error(`Failed downloading ${asset.browser_download_url}: ${dlRes.status}`);
  }

  await pipeline(dlRes.body, createWriteStream(zipPath));
  console.log('[download-whisper] Extracting archive...');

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
        if (lower.endsWith('.dll') || lower === 'whisper-cli.exe' || lower === 'main.exe') {
          copyFileSync(full, join(targetDir, entry.name));
          copied.push(entry.name);
        }
      }
    }
  }
  walk(extractDir);
  rmSync(tmpDir, { recursive: true, force: true });

  if (!existsSync(join(targetDir, 'whisper-cli.exe')) && !existsSync(join(targetDir, 'main.exe'))) {
    throw new Error('Archive extracted but whisper-cli.exe / main.exe was not found');
  }
  console.log(`[download-whisper] Installed ${copied.length} files to ${targetDir}: ${copied.join(', ')}`);
}

main().catch((err) => {
  console.error('[download-whisper] Error:', err.message);
  process.exit(1);
});
