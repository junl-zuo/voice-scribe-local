export type AppTheme =
  | 'lingbi-light'
  | 'lingbi-dark'
  | 'cloud'
  | 'sage'
  | 'rose'
  | 'obsidian'
  | 'forest'
  | 'amber';

export interface ThemeOption {
  id: AppTheme;
  name: string;
  mode: 'light' | 'dark';
  bgSwatch: string;
  accentSwatch: string;
}

export const THEME_OPTIONS: ThemeOption[] = [
  { id: 'lingbi-light', name: '灵笔流光 (浅)', mode: 'light', bgSwatch: '#f2effa', accentSwatch: '#7b5cff' },
  { id: 'lingbi-dark', name: '灵笔幻夜 (深)', mode: 'dark', bgSwatch: '#0f0d1b', accentSwatch: '#38e8ff' },
  { id: 'cloud', name: '清雾云瓷', mode: 'light', bgSwatch: '#edf0f7', accentSwatch: '#4f46e5' },
  { id: 'sage', name: '青瓷护眼', mode: 'light', bgSwatch: '#e9f2ec', accentSwatch: '#1f7a58' },
  { id: 'rose', name: '晨雾淡樱', mode: 'light', bgSwatch: '#f8eef1', accentSwatch: '#c94a6a' },
  { id: 'obsidian', name: '星夜黑曜', mode: 'dark', bgSwatch: '#151821', accentSwatch: '#7c74ff' },
  { id: 'forest', name: '墨林深绿', mode: 'dark', bgSwatch: '#121b17', accentSwatch: '#34c78d' },
  { id: 'amber', name: '暖夜琥珀', mode: 'dark', bgSwatch: '#1c1814', accentSwatch: '#e09145' }
];
