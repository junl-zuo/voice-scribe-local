export type ShortcutActionId =
  | 'toggleRecord'
  | 'togglePause'
  | 'forceCut'
  | 'bookSearch'
  | 'toggleZen'
  | 'saveNow';

export type ShortcutMap = Record<ShortcutActionId, string>;

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  toggleRecord: 'Alt+R',
  togglePause: 'Space',
  forceCut: 'Alt+Enter',
  bookSearch: 'Ctrl+Shift+F',
  toggleZen: 'Alt+Z',
  saveNow: 'Ctrl+S'
};

export const SHORTCUT_ITEMS: Array<{ id: ShortcutActionId; label: string; desc: string }> = [
  { id: 'toggleRecord', label: '开始 / 停止语音录音', desc: '开启或结束本次麦克风录音' },
  { id: 'togglePause', label: '暂停 / 继续录音', desc: '仅录音中生效，轻拍空格暂停或继续' },
  { id: 'forceCut', label: '立即出字（切段）', desc: '强制切出当前语音送去转写校对' },
  { id: 'bookSearch', label: '全书剧情检索对照', desc: '不离开当前章搜全书前文' },
  { id: 'toggleZen', label: '切换专注写作模式', desc: '进入或退出沉浸专注模式' },
  { id: 'saveNow', label: '立即保存章节', desc: '立刻写入本地存档' }
];

export function resolveShortcuts(custom?: Partial<ShortcutMap>): ShortcutMap {
  return {
    toggleRecord: custom?.toggleRecord ?? DEFAULT_SHORTCUTS.toggleRecord,
    togglePause: custom?.togglePause ?? DEFAULT_SHORTCUTS.togglePause,
    forceCut: custom?.forceCut ?? DEFAULT_SHORTCUTS.forceCut,
    bookSearch: custom?.bookSearch ?? DEFAULT_SHORTCUTS.bookSearch,
    toggleZen: custom?.toggleZen ?? DEFAULT_SHORTCUTS.toggleZen,
    saveNow: custom?.saveNow ?? DEFAULT_SHORTCUTS.saveNow
  };
}

function normalizeKeyName(key: string): string | null {
  if (!key) return null;
  if (key === 'Control' || key === 'Alt' || key === 'Shift' || key === 'Meta') return null;
  if (key === ' ') return 'Space';
  if (/^F([1-9]|1[0-2])$/i.test(key)) return key.toUpperCase();
  if (key.length === 1) return key.toUpperCase();
  if (key === 'Enter' || key === 'Tab' || key === 'ArrowUp' || key === 'ArrowDown') return key;
  return null;
}

export function eventToShortcutString(e: KeyboardEvent): string | null {
  const mainKey = normalizeKeyName(e.key);
  if (!mainKey) return null;

  const isFnKey = /^F([1-9]|1[0-2])$/.test(mainKey);
  const isStandaloneAllowed = isFnKey || mainKey === 'Space';
  const hasModifier = e.ctrlKey || e.metaKey || e.altKey || e.shiftKey;
  // Allow F1-F12 and standalone Space; other keys require a modifier
  if (!hasModifier && !isStandaloneAllowed) return null;

  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  parts.push(mainKey);
  return parts.join('+');
}

export function matchesShortcut(e: KeyboardEvent, combo: string): boolean {
  if (!combo || !combo.trim()) return false;
  const pressed = eventToShortcutString(e);
  if (!pressed) return false;
  return pressed.toLowerCase() === combo.trim().toLowerCase();
}
