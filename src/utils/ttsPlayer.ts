export interface TtsState {
  speaking: boolean;
  paused: boolean;
  currentChunk: number;
  totalChunks: number;
}

function splitForSpeech(text: string): string[] {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];

  const paragraphs = clean
    .split(/\n+/)
    .map((p) => p.replace(/^[\s\u3000]+/, '').trim())
    .filter(Boolean);

  const chunks: string[] = [];
  const maxLen = 140;

  for (const para of paragraphs) {
    if (para.length <= maxLen) {
      chunks.push(para);
      continue;
    }
    const sentences = para.split(/(?<=[。！？!?；;])/).filter(Boolean);
    let buf = '';
    for (const s of sentences) {
      if ((buf + s).length > maxLen && buf) {
        chunks.push(buf.trim());
        buf = s;
      } else {
        buf += s;
      }
    }
    if (buf.trim()) chunks.push(buf.trim());
  }

  return chunks;
}

export class LongTextTtsPlayer {
  private chunks: string[] = [];
  private index = 0;
  private rate = 1.0;
  private voiceName = '';
  private active = false;
  private paused = false;
  private onChange: (state: TtsState) => void;

  constructor(onChange: (state: TtsState) => void) {
    this.onChange = onChange;
  }

  public getVoices(): SpeechSynthesisVoice[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    const list = window.speechSynthesis.getVoices();
    // Sort Chinese voices first for convenience
    return [...list].sort((a, b) => {
      const aZh = a.lang.toLowerCase().startsWith('zh') ? 0 : 1;
      const bZh = b.lang.toLowerCase().startsWith('zh') ? 0 : 1;
      return aZh - bZh;
    });
  }

  public setRate(rate: number) {
    this.rate = rate;
  }

  public setVoiceName(name: string) {
    this.voiceName = name;
  }

  public start(text: string) {
    this.stop();
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const pieces = splitForSpeech(text);
    if (pieces.length === 0) return;

    this.chunks = pieces;
    this.index = 0;
    this.active = true;
    this.paused = false;
    this.speakCurrent();
  }

  public pause() {
    if (!this.active || this.paused) return;
    this.paused = true;
    window.speechSynthesis.pause();
    this.emit();
  }

  public resume() {
    if (!this.active || !this.paused) return;
    this.paused = false;
    window.speechSynthesis.resume();
    this.emit();
  }

  public stop() {
    this.active = false;
    this.paused = false;
    this.chunks = [];
    this.index = 0;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.emit();
  }

  private speakCurrent() {
    if (!this.active || this.index >= this.chunks.length) {
      this.stop();
      return;
    }

    this.emit();
    const utter = new SpeechSynthesisUtterance(this.chunks[this.index]);
    utter.rate = this.rate;
    utter.lang = 'zh-CN';

    const voices = this.getVoices();
    const chosen =
      (this.voiceName && voices.find((v) => v.name === this.voiceName)) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('zh'));
    if (chosen) {
      utter.voice = chosen;
    }

    utter.onend = () => {
      if (!this.active) return;
      this.index += 1;
      this.speakCurrent();
    };

    utter.onerror = () => {
      if (!this.active) return;
      this.index += 1;
      this.speakCurrent();
    };

    window.speechSynthesis.speak(utter);
  }

  private emit() {
    this.onChange({
      speaking: this.active,
      paused: this.paused,
      currentChunk: this.active ? this.index + 1 : 0,
      totalChunks: this.chunks.length
    });
  }
}
