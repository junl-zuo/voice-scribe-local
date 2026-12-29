import type { VoiceAPI } from '../electron/preload';

declare module '*.png' {
  const src: string;
  export default src;
}

declare global {
  interface Window {
    voiceAPI: VoiceAPI;
  }
}

export {};
