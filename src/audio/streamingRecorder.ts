export interface StreamingRecorderOptions {
  vadThreshold: number;
  vadSilenceMs: number;
  maxChunkMs: number;
  onLevel: (level: number, isSpeaking: boolean) => void;
  onChunk: (wavBytes: Uint8Array, durationMs: number) => void;
}

const TARGET_SAMPLE_RATE = 16000;
const MIN_CHUNK_MS = 450;
const PRE_ROLL_MS = 320;
const BREATH_GAP_MS = 180;
const SOFT_OVERFLOW_MS = 5000;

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
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, TARGET_SAMPLE_RATE, true);
  view.setUint32(28, TARGET_SAMPLE_RATE * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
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

function concatFloat32(chunks: Float32Array[]): Float32Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Float32Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export class StreamingRecorder {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private muteGain: GainNode | null = null;

  private options: StreamingRecorderOptions;
  private paused = false;
  private active = false;

  private preRoll: Float32Array[] = [];
  private preRollSamples = 0;
  private speechBuffers: Float32Array[] = [];
  private speechSamples = 0;
  private inSpeech = false;
  private silenceSamples = 0;

  constructor(options: StreamingRecorderOptions) {
    this.options = options;
  }

  public updateOptions(partial: Partial<Pick<StreamingRecorderOptions, 'vadThreshold' | 'vadSilenceMs' | 'maxChunkMs'>>) {
    this.options = { ...this.options, ...partial };
  }

  public async start(): Promise<void> {
    if (this.active) return;

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    });

    this.audioCtx = new AudioContext();
    this.source = this.audioCtx.createMediaStreamSource(this.stream);
    this.processor = this.audioCtx.createScriptProcessor(4096, 1, 1);
    this.muteGain = this.audioCtx.createGain();
    this.muteGain.gain.value = 0;

    this.resetBuffers();
    this.paused = false;
    this.active = true;

    const sampleRate = this.audioCtx.sampleRate;
    const preRollLimit = Math.floor((PRE_ROLL_MS / 1000) * TARGET_SAMPLE_RATE);

    this.processor.onaudioprocess = (event) => {
      if (!this.active || this.paused) {
        this.options.onLevel(0, false);
        return;
      }

      const raw = event.inputBuffer.getChannelData(0);
      const resampled = downsampleTo16k(raw, sampleRate);

      let sumSq = 0;
      for (let i = 0; i < resampled.length; i++) {
        sumSq += resampled[i] * resampled[i];
      }
      const rms = Math.sqrt(sumSq / Math.max(1, resampled.length));
      const isVoice = rms >= this.options.vadThreshold;

      // Normalize RMS to 0..1 for visual meter
      const level = Math.min(1, rms * 10);
      this.options.onLevel(level, isVoice || this.inSpeech);

      const silenceLimitSamples = Math.floor((this.options.vadSilenceMs / 1000) * TARGET_SAMPLE_RATE);
      const maxChunkSamples = Math.floor((this.options.maxChunkMs / 1000) * TARGET_SAMPLE_RATE);
      const breathGapSamples = Math.floor((BREATH_GAP_MS / 1000) * TARGET_SAMPLE_RATE);
      const hardMaxChunkSamples = Math.floor(
        ((this.options.maxChunkMs + SOFT_OVERFLOW_MS) / 1000) * TARGET_SAMPLE_RATE
      );

      if (!this.inSpeech) {
        this.preRoll.push(resampled);
        this.preRollSamples += resampled.length;
        while (this.preRollSamples > preRollLimit && this.preRoll.length > 1) {
          const removed = this.preRoll.shift();
          if (removed) this.preRollSamples -= removed.length;
        }

        if (isVoice) {
          this.inSpeech = true;
          this.silenceSamples = 0;
          this.speechBuffers = [...this.preRoll];
          this.speechSamples = this.preRollSamples;
          this.preRoll = [];
          this.preRollSamples = 0;
        }
      } else {
        this.speechBuffers.push(resampled);
        this.speechSamples += resampled.length;

        if (isVoice) {
          this.silenceSamples = 0;
        } else {
          this.silenceSamples += resampled.length;
        }

        // Normal pause cut OR soft-limit breath-gap cut (never slice mid-word if a breath pause is coming)
        const hitPauseCut = this.silenceSamples >= silenceLimitSamples;
        const hitSoftBreathCut =
          this.speechSamples >= maxChunkSamples && this.silenceSamples >= breathGapSamples;
        const hitHardCap = this.speechSamples >= hardMaxChunkSamples;

        if (hitPauseCut || hitSoftBreathCut || hitHardCap) {
          this.flushChunk();
        }
      }
    };

    this.source.connect(this.processor);
    this.processor.connect(this.muteGain);
    this.muteGain.connect(this.audioCtx.destination);
  }

  public setPaused(paused: boolean) {
    if (!this.active) return;
    if (paused && !this.paused) {
      this.flushChunk();
    }
    this.paused = paused;
  }

  public forceFlush() {
    if (!this.active) return;
    this.flushChunk();
  }

  public async stop(): Promise<void> {
    if (!this.active) return;
    this.active = false;
    this.flushChunk();
    this.options.onLevel(0, false);

    try {
      this.processor?.disconnect();
      this.source?.disconnect();
      this.muteGain?.disconnect();
      await this.audioCtx?.close();
    } catch {
      // ignore cleanup errors
    }

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
    }

    this.processor = null;
    this.source = null;
    this.muteGain = null;
    this.audioCtx = null;
    this.stream = null;
    this.resetBuffers();
  }

  private flushChunk() {
    if (!this.inSpeech || this.speechSamples === 0) {
      this.inSpeech = false;
      this.silenceSamples = 0;
      return;
    }

    const durationMs = Math.round((this.speechSamples / TARGET_SAMPLE_RATE) * 1000);
    const buffers = this.speechBuffers;

    this.speechBuffers = [];
    this.speechSamples = 0;
    this.inSpeech = false;
    this.silenceSamples = 0;

    if (durationMs < MIN_CHUNK_MS) {
      return;
    }

    const merged = concatFloat32(buffers);
    const wavBytes = encodeWav16kMono(merged);
    this.options.onChunk(wavBytes, durationMs);
  }

  private resetBuffers() {
    this.preRoll = [];
    this.preRollSamples = 0;
    this.speechBuffers = [];
    this.speechSamples = 0;
    this.inSpeech = false;
    this.silenceSamples = 0;
  }
}
