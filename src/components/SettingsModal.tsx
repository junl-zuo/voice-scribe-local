import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FolderOpen,
  Loader2,
  Mic,
  RefreshCw,
  Settings2,
  Sliders,
  Sparkles,
  Upload,
  X
} from 'lucide-react';
import type {
  AiProvider,
  AppSettings,
  BuiltinLlmModelInfo,
  BuiltinLlmStatus,
  DownloadProgressEvent,
  LanguageCode,
  OllamaModelInfo,
  ScenarioId,
  WhisperEngineStatus,
  WhisperModelInfo
} from '../../electron/types';
import { getScenarioPreset, SCENARIO_PRESETS } from '../presets';
import {
  DEFAULT_SHORTCUTS,
  eventToShortcutString,
  resolveShortcuts,
  SHORTCUT_ITEMS,
  type ShortcutActionId
} from '../utils/shortcuts';
import { getEffectiveWakeWord, getVoiceCommandGuide } from '../utils/voiceCommands';

interface SettingsModalProps {
  open: boolean;
  initialTab?: 'ai' | 'whisper' | 'advanced';
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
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
  builtinLlmStatus: BuiltinLlmStatus | null;
  builtinLlmModels: BuiltinLlmModelInfo[];
  llmDownloadProgress: DownloadProgressEvent | null;
  onDownloadLlmModel: (modelId: string) => void;
  onPickLlmModelFile: () => void;
  onRefreshLlmModels: () => void;
  onDataDirChanged: () => void;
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

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = 'ai',
  onClose,
  settings,
  onUpdateSettings,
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
  onRefreshOllama,
  builtinLlmStatus,
  builtinLlmModels,
  llmDownloadProgress,
  onDownloadLlmModel,
  onPickLlmModelFile,
  onRefreshLlmModels,
  onDataDirChanged
}) => {
  const [tab, setTab] = useState<'ai' | 'whisper' | 'advanced'>(initialTab);
  const [recordingShortcutId, setRecordingShortcutId] = useState<ShortcutActionId | null>(null);
  const [wakeWordDraft, setWakeWordDraft] = useState(getEffectiveWakeWord(settings.wakeWord));
  const [generatingAliases, setGeneratingAliases] = useState(false);
  const [wakeSaveNote, setWakeSaveNote] = useState<string | null>(null);
  const [testingAi, setTestingAi] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [paths, setPaths] = useState<{
    dataDir: string;
    sessionsDir: string;
    booksFile: string;
    modelsDir: string;
    isCustomDir: boolean;
  } | null>(null);

  const reloadPaths = () => {
    void window.voiceAPI.getAppPaths().then(setPaths);
  };

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setWakeWordDraft(getEffectiveWakeWord(settings.wakeWord));
      setWakeSaveNote(null);
      reloadPaths();
    }
  }, [open, initialTab, settings.wakeWord]);

  useEffect(() => {
    if (!recordingShortcutId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecordingShortcutId(null);
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        onUpdateSettings({
          ...settings,
          shortcuts: { ...(settings.shortcuts || {}), [recordingShortcutId]: '' }
        });
        setRecordingShortcutId(null);
        return;
      }
      const combo = eventToShortcutString(e);
      if (combo) {
        onUpdateSettings({
          ...settings,
          shortcuts: { ...(settings.shortcuts || {}), [recordingShortcutId]: combo }
        });
        setRecordingShortcutId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recordingShortcutId, settings, onUpdateSettings]);

  if (!open) return null;

  const activeShortcuts = resolveShortcuts(settings.shortcuts);

  const installedModels = whisperModels.filter((m) => m.installed);
  const selectedModelName =
    whisperModels.find((m) => m.filePath === settings.whisperModelPath)?.name ||
    (settings.whisperModelPath ? settings.whisperModelPath.split(/[\\/]/).pop() : '未选择模型');

  const installedLlmModels = builtinLlmModels.filter((m) => m.installed);
  const selectedLlmName =
    builtinLlmModels.find((m) => m.filePath === settings.builtinLlmModelPath)?.name ||
    (settings.builtinLlmModelPath
      ? settings.builtinLlmModelPath.split(/[\\/]/).pop()
      : '未选择 GGUF 模型');

  const currentProvider: AiProvider = settings.aiProvider || 'builtin';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <Settings2 size={16} />
            <span>应用设置</span>
          </div>
          <button className="icon-btn-sm" onClick={onClose} title="关闭设置">
            <X size={16} />
          </button>
        </div>

        <div className="settings-tabs">
          <button className={tab === 'ai' ? 'active' : ''} onClick={() => setTab('ai')}>
            <Sparkles size={13} /> AI 校对与提示词
          </button>
          <button className={tab === 'whisper' ? 'active' : ''} onClick={() => setTab('whisper')}>
            <Mic size={13} /> 语音识别与模型
          </button>
          <button className={tab === 'advanced' ? 'active' : ''} onClick={() => setTab('advanced')}>
            <Sliders size={13} /> 切段与路径
          </button>
        </div>

        <div className="modal-body settings-body">
          {tab === 'ai' && (
            <div className="settings-stack">
              <div className="settings-row-between">
                <div>
                  <strong>启用本地 AI 校对与整理</strong>
                  <div className="field-hint">关闭后将仅使用语音转写或原文写入，不调用大模型</div>
                </div>
                <label className="switch">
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

              <div className="settings-row-between">
                <div>
                  <strong>开启深度思考（Thinking 模式）</strong>
                  <div className="field-hint">
                    适用于 Qwen3 / DeepSeek-R1 等推理模型；关闭时速度更快，推荐实时语音校对时保持关闭
                  </div>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={Boolean(settings.enableThinking)}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, enableThinking: e.target.checked })
                    }
                  />
                  <span className="slider" />
                </label>
              </div>

              <div className="settings-row-between">
                <span className="card-title">AI 运行方式</span>
                <div className="segmented-tabs">
                  <button
                    className={currentProvider === 'builtin' ? 'active' : ''}
                    onClick={() => onUpdateSettings({ ...settings, aiProvider: 'builtin' })}
                  >
                    内置本地引擎 (免装 Ollama)
                  </button>
                  <button
                    className={currentProvider === 'ollama' ? 'active' : ''}
                    onClick={() => onUpdateSettings({ ...settings, aiProvider: 'ollama' })}
                  >
                    外部 Ollama 服务
                  </button>
                </div>
              </div>

              {currentProvider === 'builtin' ? (
                <div className="model-manager">
                  <div className="settings-row-between">
                    <span className="card-title">内置 llama.cpp 引擎与 GGUF 模型</span>
                    {builtinLlmStatus?.engineReady ? (
                      <span className="badge badge-ok">
                        <CheckCircle2 size={12} /> 引擎就绪
                      </span>
                    ) : (
                      <span className="badge badge-warn">
                        <AlertCircle size={12} /> 缺少引擎
                      </span>
                    )}
                  </div>

                  <label className="field">
                    <span>当前选用的内置大模型 (.gguf)</span>
                    <div className="inline-row">
                      <select
                        value={settings.builtinLlmModelPath}
                        onChange={(e) =>
                          onUpdateSettings({ ...settings, builtinLlmModelPath: e.target.value })
                        }
                      >
                        <option value="">-- 请先下方一键下载或导入本地 .gguf --</option>
                        {installedLlmModels.map((m) => (
                          <option key={m.id} value={m.filePath}>
                            {m.name} ({m.sizeLabel})
                          </option>
                        ))}
                        {settings.builtinLlmModelPath &&
                          !installedLlmModels.some(
                            (m) => m.filePath === settings.builtinLlmModelPath
                          ) && (
                            <option value={settings.builtinLlmModelPath}>{selectedLlmName}</option>
                          )}
                      </select>
                      <button
                        className="icon-btn"
                        onClick={onPickLlmModelFile}
                        title="导入本地已有的 .gguf 模型"
                      >
                        <Upload size={14} />
                      </button>
                      <button
                        className="icon-btn"
                        onClick={onRefreshLlmModels}
                        title="刷新模型列表"
                      >
                        <RefreshCw size={14} />
                      </button>
                    </div>
                  </label>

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
                      className="btn btn-xs btn-secondary"
                      onClick={() => void window.voiceAPI.openLlmModelsDir()}
                    >
                      <FolderOpen size={12} /> 打开模型目录
                    </button>
                  </div>

                  <div className="model-list">
                    {builtinLlmModels.map((m) => {
                      const isDownloading =
                        llmDownloadProgress?.modelId === m.id &&
                        llmDownloadProgress.status === 'downloading';
                      return (
                        <div key={m.id} className="model-item-wrap">
                          <div className="model-item">
                            <div className="model-item-main">
                              <div className="model-name">
                                {m.name} <span className="muted">({m.sizeLabel})</span>
                              </div>
                              <div className="model-desc">{m.description}</div>
                            </div>
                            {m.installed ? (
                              <button
                                className={`btn btn-xs ${
                                  settings.builtinLlmModelPath === m.filePath
                                    ? 'btn-primary'
                                    : 'btn-secondary'
                                }`}
                                onClick={() =>
                                  m.filePath &&
                                  onUpdateSettings({ ...settings, builtinLlmModelPath: m.filePath })
                                }
                              >
                                {settings.builtinLlmModelPath === m.filePath ? '使用中' : '选用'}
                              </button>
                            ) : (
                              <button
                                className="btn btn-xs btn-secondary"
                                disabled={Boolean(
                                  llmDownloadProgress && llmDownloadProgress.status === 'downloading'
                                )}
                                onClick={() => onDownloadLlmModel(m.id)}
                              >
                                <Download size={12} />
                                <span>
                                  {isDownloading ? `${llmDownloadProgress?.percent}%` : '直接下载'}
                                </span>
                              </button>
                            )}
                          </div>
                          {isDownloading && llmDownloadProgress && (
                            <div className="model-item-progress">
                              <div className="progress-bar-wrap">
                                <div
                                  className="progress-bar-fill"
                                  style={{ width: `${llmDownloadProgress.percent}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {llmDownloadProgress?.status === 'error' && (
                    <div className="inline-error">{llmDownloadProgress.error}</div>
                  )}
                </div>
              ) : (
                <>
                  <div className="settings-two-col">
                    <label className="field">
                      <span>Ollama 服务地址</span>
                      <div className="inline-row">
                        <input
                          type="text"
                          value={settings.ollamaBaseUrl}
                          onChange={(e) =>
                            onUpdateSettings({ ...settings, ollamaBaseUrl: e.target.value })
                          }
                          placeholder="http://127.0.0.1:11434"
                        />
                        <button
                          className="icon-btn"
                          onClick={onRefreshOllama}
                          disabled={ollamaLoading}
                          title="检测连接并刷新模型"
                        >
                          <RefreshCw size={14} className={ollamaLoading ? 'spin' : ''} />
                        </button>
                      </div>
                    </label>

                    <label className="field">
                      <span>本地 Ollama 模型 (1B~4B)</span>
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
                    </label>
                  </div>

                  <div className="ollama-status-line">
                    {ollamaConnected ? (
                      <span className="text-ok">
                        已连接 Ollama · 检测到 {ollamaModels.length} 个本地模型
                      </span>
                    ) : (
                      <span className="text-warn">{ollamaError || '未连接 Ollama'}</span>
                    )}
                  </div>
                </>
              )}

              {/* One-Click AI Pipeline Self-Test */}
              <div className="paths-box" style={{ padding: '10px 12px' }}>
                <div className="settings-row-between">
                  <div>
                    <strong style={{ fontSize: 12.5 }}>一键自检 AI 校对通路</strong>
                    <div className="field-hint">
                      发送一句短口语测试，确认当前模型连接、耗时和去口语校对是否正常
                    </div>
                  </div>
                  <button
                    className="btn btn-xs btn-secondary"
                    disabled={
                      testingAi ||
                      !settings.ollamaEnabled ||
                      (currentProvider === 'builtin'
                        ? !settings.builtinLlmModelPath
                        : !settings.ollamaModel)
                    }
                    onClick={async () => {
                      setTestingAi(true);
                      setAiTestResult(null);
                      try {
                        const res = await window.voiceAPI.polishText({
                          provider: currentProvider,
                          builtinModelPath: settings.builtinLlmModelPath,
                          threads: settings.whisperThreads,
                          enableThinking: Boolean(settings.enableThinking),
                          baseUrl: settings.ollamaBaseUrl,
                          model: settings.ollamaModel,
                          text: '嗯那个今天天气真不错，就是说有点冷',
                          systemPrompt: settings.ollamaPrompt,
                          temperature: 0.15
                        });
                        setAiTestResult({
                          ok: true,
                          message: `通路正常 (${(res.elapsedMs / 1000).toFixed(1)}s)：${res.text}`
                        });
                      } catch (err) {
                        setAiTestResult({
                          ok: false,
                          message: `调用失败：${err instanceof Error ? err.message : String(err)}`
                        });
                      } finally {
                        setTestingAi(false);
                      }
                    }}
                  >
                    {testingAi ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />}
                    <span>{testingAi ? '测试中...' : '测试 AI 校对'}</span>
                  </button>
                </div>
                {aiTestResult && (
                  <div
                    className={`field-hint ${aiTestResult.ok ? 'text-ok' : 'text-warn'}`}
                    style={{ marginTop: 6 }}
                  >
                    {aiTestResult.message}
                  </div>
                )}
              </div>

              <label className="field">
                <span>内置场景预设</span>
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
                    当前书本已自动挂载 {hotwordCount} 个人物/专有名词热词（Whisper + Ollama 双重防错）
                  </span>
                )}
              </label>

              <label className="field">
                <div className="settings-row-between">
                  <span>当前场景提示词（可自定义微调）</span>
                  <button
                    className="btn btn-xs btn-ghost"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        ollamaPrompt: getScenarioPreset(settings.scenarioId).prompt
                      })
                    }
                  >
                    恢复该场景默认
                  </button>
                </div>
                <textarea
                  className="prompt-textarea"
                  rows={6}
                  value={settings.ollamaPrompt}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, ollamaPrompt: e.target.value })
                  }
                />
              </label>
            </div>
          )}

          {tab === 'whisper' && (
            <div className="settings-stack">
              <div className="settings-row-between">
                <span className="card-title">Whisper.cpp 离线语音引擎</span>
                {whisperStatus?.ready ? (
                  <span className="badge badge-ok">
                    <CheckCircle2 size={12} /> 引擎就绪
                  </span>
                ) : (
                  <span className="badge badge-warn">
                    <AlertCircle size={12} /> 缺少引擎
                  </span>
                )}
              </div>

              <div className="settings-two-col">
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
                  <span>当前选用的语音模型</span>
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
              </div>

              <div className="model-manager">
                <div className="mirror-row">
                  <span>模型下载源:</span>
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
                    className="btn btn-xs btn-secondary"
                    onClick={() => window.voiceAPI.openModelsDir()}
                  >
                    <FolderOpen size={12} /> 打开模型目录
                  </button>
                </div>

                <div className="model-list">
                  {whisperModels.map((m) => {
                    const isDownloading =
                      downloadProgress?.modelId === m.id && downloadProgress.status === 'downloading';
                    return (
                      <div key={m.id} className="model-item-wrap">
                        <div className="model-item">
                          <div className="model-item-main">
                            <div className="model-name">
                              {m.name} <span className="muted">({m.sizeLabel})</span>
                            </div>
                            <div className="model-desc">{m.description}</div>
                          </div>
                          {m.installed ? (
                            <button
                              className={`btn btn-xs ${
                                settings.whisperModelPath === m.filePath
                                  ? 'btn-primary'
                                  : 'btn-secondary'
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
                        {isDownloading && downloadProgress && (
                          <div className="model-item-progress">
                            <div className="progress-bar-wrap">
                              <div
                                className="progress-bar-fill"
                                style={{ width: `${downloadProgress.percent}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {downloadProgress?.status === 'error' && (
                  <div className="inline-error">{downloadProgress.error}</div>
                )}
              </div>
            </div>
          )}

          {tab === 'advanced' && (
            <div className="settings-stack">
              <label className="field">
                <span>停顿断句时长: {settings.vadSilenceMs} ms（说话停顿多久自动切出一段转写）</span>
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
                <span>最长切片时长: {(settings.maxChunkMs / 1000).toFixed(0)} 秒（到点后自动找换气空隙切段，不硬劈词）</span>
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

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={Boolean(settings.batchPolishOnStop)}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, batchPolishOnStop: e.target.checked })
                  }
                />
                <span>
                  停录后再整段统一校对（录音时实时出原文，暂停/停止或按 Alt+S 后一次性交给 AI 校对，彻底避免断句割裂）
                </span>
              </label>

              <label className="field">
                <span>人声检测灵敏度阈值: {settings.vadThreshold.toFixed(3)}（越小越灵敏）</span>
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
                <span>Whisper CPU 推理线程数: {settings.whisperThreads}</span>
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

              {paths && (
                <div className="paths-box">
                  <div className="card-title">本地文件存储路径</div>
                  <div className="path-row">
                    <div className="path-info">
                      <span className="path-label">文稿存档目录</span>
                      <code className="path-value">{paths.sessionsDir}</code>
                    </div>
                    <button
                      className="btn btn-xs btn-secondary"
                      onClick={() => void window.voiceAPI.openPath(paths.sessionsDir)}
                    >
                      <FolderOpen size={12} /> 打开
                    </button>
                  </div>
                  <div className="path-row">
                    <div className="path-info">
                      <span className="path-label">语音模型目录</span>
                      <code className="path-value">{paths.modelsDir}</code>
                    </div>
                    <button
                      className="btn btn-xs btn-secondary"
                      onClick={() => void window.voiceAPI.openPath(paths.modelsDir)}
                    >
                      <FolderOpen size={12} /> 打开
                    </button>
                  </div>
                  <div className="path-row">
                    <div className="path-info">
                      <span className="path-label">
                        应用数据根目录（含书库与章节）{paths.isCustomDir ? ' · 自定义目录' : ''}
                      </span>
                      <code className="path-value">{paths.dataDir}</code>
                    </div>
                    <div className="inline-row">
                      <button
                        className="btn btn-xs btn-secondary"
                        onClick={async () => {
                          const res = await window.voiceAPI.pickCustomDataDir();
                          if (!res.canceled) {
                            reloadPaths();
                            onDataDirChanged();
                          }
                        }}
                      >
                        更改目录
                      </button>
                      {paths.isCustomDir && (
                        <button
                          className="btn btn-xs btn-ghost"
                          onClick={async () => {
                            await window.voiceAPI.resetCustomDataDir();
                            reloadPaths();
                            onDataDirChanged();
                          }}
                        >
                          恢复默认
                        </button>
                      )}
                      <button
                        className="btn btn-xs btn-secondary"
                        onClick={() => void window.voiceAPI.openPath(paths.dataDir)}
                      >
                        <FolderOpen size={12} /> 打开
                      </button>
                    </div>
                  </div>
                  <div className="path-row">
                    <div className="path-info">
                      <span className="path-label">
                        每日自动防丢稿备份目录（关闭软件自动备份，保留最近 14 天）
                      </span>
                      <code className="path-value">
                        {settings.autoBackupDir || `${paths.dataDir}\\auto-backups`}
                      </code>
                    </div>
                    <div className="inline-row">
                      <button
                        className="btn btn-xs btn-secondary"
                        onClick={async () => {
                          const res = await window.voiceAPI.pickAutoBackupDir();
                          if (!res.canceled && res.dir) {
                            onUpdateSettings({ ...settings, autoBackupDir: res.dir });
                          }
                        }}
                      >
                        选备份目录
                      </button>
                      <button
                        className="btn btn-xs btn-primary"
                        onClick={async () => {
                          const res = await window.voiceAPI.runDailyAutoBackup();
                          void window.voiceAPI.openPath(res.backupDir);
                        }}
                      >
                        立即备份
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="paths-box">
                <div className="card-title">自定义语音唤醒词（最少 4 个字，防止正文误唤起）</div>
                <div className="inline-row" style={{ marginTop: 6 }}>
                  <input
                    type="text"
                    className="story-text-input"
                    style={{ flex: 1 }}
                    value={wakeWordDraft}
                    onChange={(e) => {
                      setWakeWordDraft(e.target.value);
                      setWakeSaveNote(null);
                    }}
                    placeholder="如：魔法小灵、魔法点点、超级点点（至少 4 字）"
                  />
                  <button
                    className="btn btn-xs btn-primary"
                    disabled={wakeWordDraft.trim().length < 4 || generatingAliases}
                    onClick={async () => {
                      const cleanWord = wakeWordDraft.trim();
                      if (cleanWord.length < 4) return;
                      setGeneratingAliases(true);
                      setWakeSaveNote(null);
                      let aliases: string[] = [];
                      const canAi =
                        settings.ollamaEnabled &&
                        (currentProvider === 'builtin'
                          ? Boolean(settings.builtinLlmModelPath)
                          : Boolean(settings.ollamaModel));
                      if (canAi) {
                        aliases = await window.voiceAPI.generateWakeWordAliases({
                          provider: currentProvider,
                          builtinModelPath: settings.builtinLlmModelPath,
                          threads: settings.whisperThreads,
                          baseUrl: settings.ollamaBaseUrl,
                          model: settings.ollamaModel,
                          wakeWord: cleanWord
                        });
                      }
                      onUpdateSettings({
                        ...settings,
                        wakeWord: cleanWord,
                        wakeWordAliases: aliases
                      });
                      setGeneratingAliases(false);
                      setWakeSaveNote(
                        aliases.length > 0
                          ? `已生效！AI 已自动生成 ${aliases.length} 个同音容错（${aliases.join('、')}），并已开启 1 字模糊匹配。`
                          : '已生效！已自动注入语音热词并开启 4 字允许 1 字模糊容错。'
                      );
                    }}
                  >
                    {generatingAliases ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />}
                    <span>{generatingAliases ? 'AI 生成容错中...' : '保存并自动生成容错'}</span>
                  </button>
                </div>
                {wakeWordDraft.trim().length > 0 && wakeWordDraft.trim().length < 4 && (
                  <div className="field-hint text-warn" style={{ marginTop: 4 }}>
                    唤醒词至少需要 4 个字，防止写小说时误唤起。
                  </div>
                )}
                {wakeSaveNote ? (
                  <div className="field-hint text-ok" style={{ marginTop: 4 }}>
                    {wakeSaveNote}
                  </div>
                ) : (
                  <div className="field-hint" style={{ marginTop: 4 }}>
                    当前生效唤醒词：<strong>{getEffectiveWakeWord(settings.wakeWord)}</strong>
                    {settings.wakeWordAliases && settings.wakeWordAliases.length > 0
                      ? ` · AI 容错词：${settings.wakeWordAliases.join('、')}`
                      : ' · 已启用 1 字容错模糊匹配与 Whisper 热词注入'}
                  </div>
                )}
              </div>

              <div className="paths-box">
                <div className="card-title">
                  「{getEffectiveWakeWord(settings.wakeWord)}」语音指令速查表（在顶部栏点击「语音控制」开启/关闭待命）
                </div>
                <div className="voice-cmd-grid">
                  {getVoiceCommandGuide(settings.wakeWord).map((item) => (
                    <div key={item.phrase} className="voice-cmd-row">
                      <code>{item.phrase}</code>
                      <span className="muted">{item.desc}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="paths-box">
                <div className="settings-row-between">
                  <div className="card-title">自定义快捷键（点击按键框后直接按下新组合键，支持 F1~F12）</div>
                  <button
                    className="btn btn-xs btn-ghost"
                    onClick={() => {
                      setRecordingShortcutId(null);
                      onUpdateSettings({ ...settings, shortcuts: { ...DEFAULT_SHORTCUTS } });
                    }}
                  >
                    恢复默认
                  </button>
                </div>
                <div className="voice-cmd-grid">
                  {SHORTCUT_ITEMS.map((item) => {
                    const isRec = recordingShortcutId === item.id;
                    const val = activeShortcuts[item.id];
                    return (
                      <div key={item.id} className="voice-cmd-row">
                        <div>
                          <strong>{item.label}</strong>
                          <span className="muted" style={{ marginLeft: 8 }}>
                            {item.desc}
                          </span>
                        </div>
                        <button
                          className={`shortcut-key-btn ${isRec ? 'recording' : ''}`}
                          onClick={() => setRecordingShortcutId(isRec ? null : item.id)}
                          title="点击后按下新快捷键（Esc 取消，Backspace 清空）"
                        >
                          {isRec ? '请按下快捷键...' : val || '未设置'}
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div className="field-hint" style={{ marginTop: 6 }}>
                  支持 <code>Space</code> 空格键（非打字状态生效）、<code>Alt+Space</code> / <code>F1~F12</code> 等随时生效；<code>Ctrl+Enter</code> 发送草稿、<code>Ctrl+F</code> 查找为内置快捷键。
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-primary" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  );
};
