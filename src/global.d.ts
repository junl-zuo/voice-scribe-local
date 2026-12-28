import type { VoiceAPI } from '../electron/preload';

declare global {
  interface Window {
    voiceAPI: VoiceAPI;
  }
}

export {};
