const TARGET_SAMPLE_RATE = 16000;

function downsampleTo16k(input: Float32Array, inputSampleRate: number): Float32Array {
  if (inputSampleRate === TARGET_SAMPLE_RATE) {
    return input;
  }
  const ratio = inputSampleRate / TARGET_SAMPLE_RATE;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    output[i] = count > 0 ? sum / count : 0;
  }
  return output;
}

function encodeWav16kMono(samples: Float32Array): Uint8Array {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, TARGET_SAMPLE_RATE, true);
  view.setUint32(28, TARGET_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

/**
 * Decodes m4a / mp4 / aac / webm / etc. using Electron's built-in Chromium AudioContext
 * with zero external FFmpeg dependency, returning 16kHz mono PCM WAV bytes for whisper.cpp.
 */
export async function decodeAudioBytesToWav16k(fileBytes: Uint8Array): Promise<Uint8Array> {
  const ctx = new AudioContext();
  try {
    const arrayBuffer = fileBytes.buffer.slice(
      fileBytes.byteOffset,
      fileBytes.byteOffset + fileBytes.byteLength
    ) as ArrayBuffer;
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);

    const numChannels = audioBuffer.numberOfChannels;
    const length = audioBuffer.length;
    const mono = new Float32Array(length);

    if (numChannels === 1) {
      mono.set(audioBuffer.getChannelData(0));
    } else {
      for (let ch = 0; ch < numChannels; ch++) {
        const data = audioBuffer.getChannelData(ch);
        for (let i = 0; i < length; i++) {
          mono[i] += data[i] / numChannels;
        }
      }
    }

    const resampled = downsampleTo16k(mono, audioBuffer.sampleRate);
    return encodeWav16kMono(resampled);
  } finally {
    await ctx.close().catch(() => {});
  }
}

export interface DecodedAudioChunk {
  wavBytes: Uint8Array;
  durationMs: number;
}

/**
 * Decodes any browser-supported audio file (wav/mp3/flac/ogg/m4a/mp4/aac/webm)
 * and splits long recordings into ~35s chunks at the quietest breath/silence points
 * so large 1-2 hour files transcribe incrementally without timeout or word splitting.
 */
export async function decodeAndChunkAudioBytes(
  fileBytes: Uint8Array,
  options?: { minChunkSec?: number; targetChunkSec?: number; maxChunkSec?: number }
): Promise<DecodedAudioChunk[]> {
  const minChunkSec = options?.minChunkSec ?? 25;
  const targetChunkSec = options?.targetChunkSec ?? 35;
  const maxChunkSec = options?.maxChunkSec ?? 45;

  const ctx = new AudioContext();
  try {
    const arrayBuffer = fileBytes.buffer.slice(
      fileBytes.byteOffset,
      fileBytes.byteOffset + fileBytes.byteLength
    ) as ArrayBuffer;
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);

    const numChannels = audioBuffer.numberOfChannels;
    const length = audioBuffer.length;
    const mono = new Float32Array(length);

    if (numChannels === 1) {
      mono.set(audioBuffer.getChannelData(0));
    } else {
      for (let ch = 0; ch < numChannels; ch++) {
        const data = audioBuffer.getChannelData(ch);
        for (let i = 0; i < length; i++) {
          mono[i] += data[i] / numChannels;
        }
      }
    }

    const resampled = downsampleTo16k(mono, audioBuffer.sampleRate);
    const totalSamples = resampled.length;
    const maxSamples = maxChunkSec * TARGET_SAMPLE_RATE;

    // Short audio: keep as a single clean chunk
    if (totalSamples <= maxSamples) {
      return [
        {
          wavBytes: encodeWav16kMono(resampled),
          durationMs: Math.round((totalSamples / TARGET_SAMPLE_RATE) * 1000)
        }
      ];
    }

    const chunks: DecodedAudioChunk[] = [];
    const windowSize = Math.floor(0.08 * TARGET_SAMPLE_RATE); // 80ms energy window
    let start = 0;

    while (start < totalSamples) {
      const remaining = totalSamples - start;
      if (remaining <= maxSamples) {
        const slice = resampled.subarray(start, totalSamples);
        chunks.push({
          wavBytes: encodeWav16kMono(slice),
          durationMs: Math.round((slice.length / TARGET_SAMPLE_RATE) * 1000)
        });
        break;
      }

      const searchStart = start + minChunkSec * TARGET_SAMPLE_RATE;
      const searchEnd = Math.min(totalSamples, start + maxSamples);
      const preferred = start + targetChunkSec * TARGET_SAMPLE_RATE;

      let bestPos = preferred;
      let bestScore = Number.POSITIVE_INFINITY;

      for (let pos = searchStart; pos + windowSize <= searchEnd; pos += windowSize) {
        let sumSq = 0;
        for (let i = pos; i < pos + windowSize; i++) {
          const v = resampled[i];
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / windowSize);
        // Slightly prefer cuts closer to targetChunkSec when silence levels are similar
        const distPenalty = Math.abs(pos - preferred) / (TARGET_SAMPLE_RATE * 1000);
        const score = rms + distPenalty;
        if (score < bestScore) {
          bestScore = score;
          bestPos = pos + Math.floor(windowSize / 2);
        }
      }

      const slice = resampled.subarray(start, bestPos);
      chunks.push({
        wavBytes: encodeWav16kMono(slice),
        durationMs: Math.round((slice.length / TARGET_SAMPLE_RATE) * 1000)
      });
      start = bestPos;
    }

    return chunks;
  } finally {
    await ctx.close().catch(() => {});
  }
}
