import React, { useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Feather,
  FilePlus2,
  FileText,
  FolderOpen,
  Moon,
  PanelLeftClose,
  Pencil,
  Plus,
  RefreshCw,
  Settings2,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import type {
  AppSettings,
  BookProject,
  DownloadProgressEvent,
  LanguageCode,
  OllamaModelInfo,
  ScenarioId,
  SessionSummary,
  WhisperEngineStatus,
  WhisperModelInfo
} from '../../electron/types';
import { getScenarioPreset, SCENARIO_PRESETS } from '../presets';

export type AppTheme = 'cloud' | 'sage' | 'rose' | 'obsidian' | 'forest' | 'amber';

export interface ThemeOption {
  id: AppTheme;
  name: string;
  mode: 'light' | 'dark';
  bgSwatch: string;
  accentSwatch: string;
}

export const THEME_OPTIONS: ThemeOption[] = [
  { id: 'cloud', name: '清雾云瓷', mode: 'light', bgSwatch: '#edf0f7', accentSwatch: '#4f46e5' },
  { id: 'sage', name: '青瓷护眼', mode: 'light', bgSwatch: '#e9f2ec', accentSwatch: '#1f7a58' },
  { id: 'rose', name: '晨雾淡樱', mode: 'light', bgSwatch: '#f8eef1', accentSwatch: '#c94a6a' },
  { id: 'obsidian', name: '星夜黑曜', mode: 'dark', bgSwatch: '#151821', accentSwatch: '#7c74ff' },
  { id: 'forest', name: '墨林深绿', mode: 'dark', bgSwatch: '#121b17', accentSwatch: '#34c78d' },
  { id: 'amber', name: '暖夜琥珀', mode: 'dark', bgSwatch: '#1c1814', accentSwatch: '#e09145' }
];

interface ControlPanelProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  books: BookProject[];
  activeBook: BookProject | null;
  bookChapters: SessionSummary[];
  activeSessionId: string;
  onSelectBook: (bookId: string) => void;
  onCreateBook: (name: string) => void;
  onRenameBook: (bookId: string, name: string) => void;
  onDeleteBook: (bookId: string) => void;
  onSelectChapter: (sessionId: string) => void;
  onCreateChapter: () => void;
  onRenameChapter: (sessionId: string, newTitle: string) => void;
  onDeleteChapter: (sessionId: string) => void;
  theme: AppTheme;
  onToggleTheme: () => void;
  onCollapseSidebar: () => void;
  hotwordCount: number;
  whisperStatus: WhisperEngineStatus | null;
  whisperModels: WhisperModelInfo[];
  downloadProgress: DownloadProgressEvent | null;
  onDownloadModel: (modelId: string) => void;
  onPickModelFile: () => void;
  onRefreshModels: () => void;
  ollamaConnected: boolean;
  ollamaError?: string;
  ollamaModels: OllamaModelInfo[];
  ollamaLoading: boolean;
  onRefreshOllama: () => void;
}

const LANGUAGES: Array<{ code: LanguageCode; label: string }> = [
  { code: 'auto', label: '自动检测 (多语种)' },
  { code: 'zh', label: '中文 (普通话)' },
  { code: 'en', label: 'English (英语)' },
  { code: 'ja', label: '日本語 (日语)' },
  { code: 'ko', label: '한국어 (韩语)' },
  { code: 'fr', label: 'Français (法语)' },
  { code: 'de', label: 'Deutsch (德语)' },
  { code: 'es', label: 'Español (西班牙语)' }
];

export const ControlPanel: React.FC<ControlPanelProps> = ({
  settings,
  onUpdateSettings,
  books,
  activeBook,
  bookChapters,
  activeSessionId,
  onSelectBook,
  onCreateBook,
  onRenameBook,
  onDeleteBook,
  onSelectChapter,
  onCreateChapter,
  onRenameChapter,
  onDeleteChapter,
  theme,
  onToggleTheme,
  onCollapseSidebar,
  hotwordCount,
  whisperStatus,
  whisperModels,
  downloadProgress,
  onDownloadModel,
  onPickModelFile,
  onRefreshModels,
  ollamaConnected,
  ollamaError,
  ollamaModels,
  ollamaLoading,
  onRefreshOllama
}) => {
  const [showModels, setShowModels] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [bookInputMode, setBookInputMode] = useState<'none' | 'create' | 'rename'>('none');
  const [bookNameDraft, setBookNameDraft] = useState('');
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [chapterTitleDraft, setChapterTitleDraft] = useState('');

  const handleConfirmBookInput = () => {
    const clean = bookNameDraft.trim();
    if (!clean) return;
    if (bookInputMode === 'create') {
      onCreateBook(clean);
    } else if (bookInputMode === 'rename' && activeBook) {
      onRenameBook(activeBook.id, clean);
    }
    setBookInputMode('none');
    setBookNameDraft('');
  };

  const handleConfirmChapterRename = () => {
    if (!editingChapterId) return;
    const clean = chapterTitleDraft.trim();
    if (clean) {
      onRenameChapter(editingChapterId, clean);
    }
    setEditingChapterId(null);
    setChapterTitleDraft('');
  };

  const installedModels = whisperModels.filter((m) => m.installed);
  const selectedModelName =
    whisperModels.find((m) => m.filePath === settings.whisperModelPath)?.name ||
    (settings.whisperModelPath ? settings.whisperModelPath.split(/[\\/]/).pop() : '未选择模型');

  return (
    <aside className="panel panel-left">
      <div className="brand-header">
        <div className="brand-mark">
          <Feather size={16} />
        </div>
        <div className="brand-text">
          <h1>VoiceScribe</h1>
          <p className="subtitle">本地写作 · 实时转写</p>
        </div>
        <div className="brand-tools">
          <button
            className="icon-btn"
            onClick={onToggleTheme}
            title={theme === 'cloud' ? '切换到深色主题' : '切换到浅色主题'}
          >
            {theme === 'cloud' ? <Moon size={15} /> : <Sun size={15} />}
          </button>
          <button
            className="icon-btn"
            onClick={onCollapseSidebar}
            title="折叠左侧配置栏，专注写作"
          >
            <PanelLeftClose size={15} />
          </button>
        </div>
      </div>

      {/* Book Library & Chapters */}
      <section className="card library-card">
        <div className="card-title-row">
          <span className="card-title">
            <BookMarked size={14} /> 我的书库
          </span>
          <div className="book-mini-actions">
            <button
              className="icon-btn-sm"
              onClick={() => {
                setBookInputMode('create');
                setBookNameDraft('');
              }}
              title="新建一本书"
            >
              <Plus size={14} />
            </button>
            {activeBook && (
              <button
                className="icon-btn-sm"
                onClick={() => {
                  setBookInputMode('rename');
                  setBookNameDraft(activeBook.name);
                }}
                title="重命名当前书本"
              >
                <Pencil size={12} />
              </button>
            )}
            {activeBook && books.length > 1 && (
              <button
                className="icon-btn-sm danger"
                onClick={() => onDeleteBook(activeBook.id)}
                title="删除当前书本（保留历史文稿）"
              >
                <Trash2 size={12} />
              </button>
            )}
          </div>
        </div>

        {bookInputMode !== 'none' ? (
          <div className="inline-row">
            <input
              type="text"
              className="book-inline-input"
              autoFocus
              value={bookNameDraft}
              onChange={(e) => setBookNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleConfirmBookInput();
                if (e.key === 'Escape') setBookInputMode('none');
              }}
              placeholder={bookInputMode === 'create' ? '输入新书名，回车创建...' : '输入新书名...'}
            />
            <button className="icon-btn" onClick={handleConfirmBookInput} title="确认">
              <Check size={14} />
            </button>
            <button className="icon-btn" onClick={() => setBookInputMode('none')} title="取消">
              <X size={14} />
            </button>
          </div>
        ) : (
          <label className="field">
            <select
              value={activeBook?.id || ''}
              onChange={(e) => onSelectBook(e.target.value)}
            >
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  《{b.name}》 ({b.storyBible.characters.length} 人物)
                </option>
              ))}
            </select>
          </label>
        )}

        {/* Chapter Directory inside active book */}
        <div className="chapter-section">
          <div className="chapter-header-row">
            <span className="chapter-header-label">章节目录 ({bookChapters.length})</span>
            <button
              className="btn btn-xs btn-secondary"
              onClick={onCreateChapter}
              title="在当前书本下新建一章"
            >
              <FilePlus2 size={12} /> 新建章节
            </button>
          </div>

          <div className="chapter-list">
            {bookChapters.length === 0 ? (
              <div className="chapter-empty">当前正在写新章节，输入文字后自动归档</div>
            ) : (
              bookChapters.map((ch) => {
                const isActive = ch.id === activeSessionId;
                const isEditing = editingChapterId === ch.id;
                return (
                  <div
                    key={ch.id}
                    className={`chapter-item ${isActive ? 'active' : ''}`}
                  >
                    {isEditing ? (
                      <div className="inline-row" style={{ flex: 1 }}>
                        <input
                          type="text"
                          className="book-inline-input"
                          autoFocus
                          value={chapterTitleDraft}
                          onChange={(e) => setChapterTitleDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleConfirmChapterRename();
                            if (e.key === 'Escape') setEditingChapterId(null);
                          }}
                          onBlur={handleConfirmChapterRename}
                        />
                      </div>
                    ) : (
                      <>
                        <button
                          className="chapter-select-btn"
                          onClick={() => onSelectChapter(ch.id)}
                          title={`切换到：${ch.title}`}
                        >
                          <FileText size={12} className="chapter-icon" />
                          <span className="chapter-title">{ch.title}</span>
                          <span className="chapter-chars">{ch.charCount}字</span>
                        </button>
                        <div className="chapter-row-actions">
                          <button
                            className="icon-btn-sm"
                            onClick={() => {
                              setEditingChapterId(ch.id);
                              setChapterTitleDraft(ch.title);
                            }}
                            title="重命名章节"
                          >
                            <Pencil size={11} />
                          </button>
                          {bookChapters.length > 1 && (
                            <button
                              className="icon-btn-sm danger"
                              onClick={() => onDeleteChapter(ch.id)}
                              title="删除章节"
                            >
                              <Trash2 size={11} />
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Scenario & Ollama AI Polish Config */}
      <section className="card">
        <div className="card-title-row">
          <span className="card-title">
            <Sparkles size={14} /> 创作场景与 AI 校对
          </span>
          <label className="switch" title="开启或关闭本地 Ollama 校对">
            <input
              type="checkbox"
              checked={settings.ollamaEnabled}
              onChange={(e) =>
                onUpdateSettings({ ...settings, ollamaEnabled: e.target.checked })
              }
            />
            <span className="slider" />
          </label>
        </div>

        <label className="field">
          <span>场景模式与内置提示词</span>
          <select
            value={settings.scenarioId}
            onChange={(e) => {
              const nextId = e.target.value as ScenarioId;
              const preset = getScenarioPreset(nextId);
              onUpdateSettings({
                ...settings,
                scenarioId: nextId,
                ollamaPrompt: preset.prompt
              });
            }}
          >
            {SCENARIO_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>
          <span className="field-hint">{getScenarioPreset(settings.scenarioId).shortDesc}</span>
          {hotwordCount > 0 && (
            <span className="field-hint text-ok">
              已启用 {hotwordCount} 个人物/专有名词热词（识别+校对双重防错）
            </span>
          )}
        </label>

        <label className="field">
          <span>本地 Ollama 模型 (1B~4B)</span>
          <div className="inline-row">
            <select
              value={settings.ollamaModel}
              disabled={!settings.ollamaEnabled || ollamaModels.length === 0}
              onChange={(e) =>
                onUpdateSettings({ ...settings, ollamaModel: e.target.value })
              }
            >
              {ollamaModels.length === 0 ? (
                <option value="">请先启动 Ollama 并刷新</option>
              ) : (
                ollamaModels.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name}
                    {m.parameterSize ? ` (${m.parameterSize})` : ''}
                  </option>
                ))
              )}
            </select>
            <button
              className="icon-btn"
              onClick={onRefreshOllama}
              disabled={ollamaLoading}
              title="检测 Ollama 并刷新模型列表"
            >
              <RefreshCw size={14} className={ollamaLoading ? 'spin' : ''} />
            </button>
          </div>
        </label>

        <div className="ollama-status-line">
          {ollamaConnected ? (
            <span className="text-ok">Ollama 已连接 · {ollamaModels.length} 个本地模型</span>
          ) : (
            <span className="text-warn">{ollamaError || '未连接 Ollama（可仅录音转写）'}</span>
          )}
        </div>

        <button className="collapse-toggle" onClick={() => setShowPrompt((v) => !v)}>
          {showPrompt ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          <span>查看 / 自定义提示词与服务地址</span>
        </button>

        {showPrompt && (
          <div className="prompt-editor-box">
            <label className="field" style={{ width: '100%' }}>
              <span>Ollama 服务地址</span>
              <input
                type="text"
                value={settings.ollamaBaseUrl}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, ollamaBaseUrl: e.target.value })
                }
                placeholder="http://127.0.0.1:11434"
              />
            </label>
            <textarea
              className="prompt-textarea"
              rows={6}
              value={settings.ollamaPrompt}
              onChange={(e) =>
                onUpdateSettings({ ...settings, ollamaPrompt: e.target.value })
              }
            />
            <button
              className="btn btn-xs btn-ghost"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  ollamaPrompt: getScenarioPreset(settings.scenarioId).prompt
                })
              }
            >
              恢复该场景默认提示词
            </button>
          </div>
        )}
      </section>

      {/* Whisper ASR Config */}
      <section className="card">
        <div className="card-title-row">
          <span className="card-title">语音识别 (Whisper.cpp)</span>
          {whisperStatus?.ready ? (
            <span className="badge badge-ok">
              <CheckCircle2 size={12} /> 就绪
            </span>
          ) : (
            <span className="badge badge-warn">
              <AlertCircle size={12} /> 缺引擎
            </span>
          )}
        </div>

        <label className="field">
          <span>识别语言</span>
          <select
            value={settings.language}
            onChange={(e) =>
              onUpdateSettings({ ...settings, language: e.target.value as LanguageCode })
            }
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>语音模型</span>
          <div className="inline-row">
            <select
              value={settings.whisperModelPath}
              onChange={(e) =>
                onUpdateSettings({ ...settings, whisperModelPath: e.target.value })
              }
            >
              <option value="">-- 请选择或下方下载模型 --</option>
              {installedModels.map((m) => (
                <option key={m.id} value={m.filePath}>
                  {m.name} ({m.sizeLabel})
                </option>
              ))}
              {settings.whisperModelPath &&
                !installedModels.some((m) => m.filePath === settings.whisperModelPath) && (
                  <option value={settings.whisperModelPath}>{selectedModelName}</option>
                )}
            </select>
            <button className="icon-btn" onClick={onPickModelFile} title="导入本地 .bin 模型">
              <Upload size={14} />
            </button>
            <button className="icon-btn" onClick={onRefreshModels} title="刷新模型列表">
              <RefreshCw size={14} />
            </button>
          </div>
        </label>

        <button className="collapse-toggle" onClick={() => setShowModels((v) => !v)}>
          {showModels ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          <span>模型下载与管理 ({installedModels.length}/{whisperModels.length})</span>
        </button>

        {showModels && (
          <div className="model-manager">
            <div className="mirror-row">
              <span>下载源:</span>
              <select
                value={settings.modelDownloadMirror}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    modelDownloadMirror: e.target.value as 'hf-mirror' | 'huggingface'
                  })
                }
              >
                <option value="hf-mirror">国内镜像 (hf-mirror.com)</option>
                <option value="huggingface">官方源 (huggingface.co)</option>
              </select>
              <button
                className="icon-btn"
                onClick={() => window.voiceAPI.openModelsDir()}
                title="打开模型存放目录"
              >
                <FolderOpen size={14} />
              </button>
            </div>

            <div className="model-list">
              {whisperModels.map((m) => {
                const isDownloading =
                  downloadProgress?.modelId === m.id && downloadProgress.status === 'downloading';
                return (
                  <div key={m.id} className="model-item">
                    <div className="model-item-main">
                      <div className="model-name">
                        {m.name} <span className="muted">({m.sizeLabel})</span>
                      </div>
                      <div className="model-desc">{m.description}</div>
                    </div>
                    {m.installed ? (
                      <button
                        className={`btn btn-xs ${
                          settings.whisperModelPath === m.filePath ? 'btn-primary' : 'btn-secondary'
                        }`}
                        onClick={() =>
                          m.filePath &&
                          onUpdateSettings({ ...settings, whisperModelPath: m.filePath })
                        }
                      >
                        {settings.whisperModelPath === m.filePath ? '使用中' : '选用'}
                      </button>
                    ) : (
                      <button
                        className="btn btn-xs btn-secondary"
                        disabled={Boolean(
                          downloadProgress && downloadProgress.status === 'downloading'
                        )}
                        onClick={() => onDownloadModel(m.id)}
                      >
                        <Download size={12} />
                        <span>{isDownloading ? `${downloadProgress?.percent}%` : '下载'}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {downloadProgress?.status === 'downloading' && (
              <div className="progress-bar-wrap">
                <div
                  className="progress-bar-fill"
                  style={{ width: `${downloadProgress.percent}%` }}
                />
              </div>
            )}
            {downloadProgress?.status === 'error' && (
              <div className="inline-error">{downloadProgress.error}</div>
            )}
          </div>
        )}
      </section>

      {/* Advanced VAD / Thread Settings */}
      <section className="card">
        <button className="collapse-toggle" onClick={() => setShowAdvanced((v) => !v)}>
          <Settings2 size={14} />
          <span>切段灵敏度与线程参数</span>
          {showAdvanced ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>

        {showAdvanced && (
          <div className="advanced-grid">
            <label className="field">
              <span>停顿断句时长: {settings.vadSilenceMs} ms</span>
              <input
                type="range"
                min={400}
                max={2000}
                step={100}
                value={settings.vadSilenceMs}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, vadSilenceMs: Number(e.target.value) })
                }
              />
            </label>

            <label className="field">
              <span>最长切片时长: {(settings.maxChunkMs / 1000).toFixed(0)} 秒</span>
              <input
                type="range"
                min={4000}
                max={15000}
                step={1000}
                value={settings.maxChunkMs}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, maxChunkMs: Number(e.target.value) })
                }
              />
            </label>

            <label className="field">
              <span>人声检测阈值: {settings.vadThreshold.toFixed(3)}</span>
              <input
                type="range"
                min={0.005}
                max={0.05}
                step={0.002}
                value={settings.vadThreshold}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, vadThreshold: Number(e.target.value) })
                }
              />
            </label>

            <label className="field">
              <span>Whisper CPU 线程数: {settings.whisperThreads}</span>
              <input
                type="range"
                min={1}
                max={12}
                step={1}
                value={settings.whisperThreads}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, whisperThreads: Number(e.target.value) })
                }
              />
            </label>
          </div>
        )}
      </section>
    </aside>
  );
};
