export type AmbientSoundKind = 'off' | 'rain' | 'wind' | 'stream';

/**
 * Pure Web Audio API offline ambient sound synthesizer (0 external files).
 * Supports smooth volume changes and automatic mute-ducking when recording voice.
 */
export class AmbientNoisePlayer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sourceNode: AudioBufferSourceNode | null = null;
  private lfoNode: OscillatorNode | null = null;
  private kind: AmbientSoundKind = 'off';
  private volume = 0.25;
  private mutedForVoice = false;

  public getKind(): AmbientSoundKind {
    return this.kind;
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0.02, Math.min(1, vol));
    this.applyGain();
  }

  public setMutedForVoice(muted: boolean) {
    if (this.mutedForVoice === muted) return;
    this.mutedForVoice = muted;
    this.applyGain();
  }

  private applyGain() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = this.mutedForVoice || this.kind === 'off' ? 0 : this.volume * 0.42;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(target, now, 0.08);
  }

  public stop() {
    this.kind = 'off';
    try {
      this.sourceNode?.stop();
    } catch {
      // ignore
    }
    try {
      this.lfoNode?.stop();
    } catch {
      // ignore
    }
    this.sourceNode = null;
    this.lfoNode = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }

  public play(kind: AmbientSoundKind) {
    if (kind === 'off') {
      this.stop();
      return;
    }
    if (this.kind === kind && this.ctx) {
      this.applyGain();
      return;
    }

    this.stop();
    this.kind = kind;

    const ctx = new AudioContext();
    this.ctx = ctx;

    // Generate 4 seconds of soft pink-ish noise buffer
    const bufferSize = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    gain.gain.value = 0;

    if (kind === 'rain') {
      filter.type = 'lowpass';
      filter.frequency.value = 1150;
      filter.Q.value = 0.6;
    } else if (kind === 'wind') {
      filter.type = 'bandpass';
      filter.frequency.value = 380;
      filter.Q.value = 1.6;
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.14;
      lfoGain.gain.value = 160;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      this.lfoNode = lfo;
    } else {
      // stream
      filter.type = 'bandpass';
      filter.frequency.value = 680;
      filter.Q.value = 0.85;
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.35;
      lfoGain.gain.value = 95;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      this.lfoNode = lfo;
    }

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();

    this.sourceNode = src;
    this.masterGain = gain;
    this.applyGain();
  }
}
