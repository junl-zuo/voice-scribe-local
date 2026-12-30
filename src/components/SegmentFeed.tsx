import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  FileAudio,
  FileText,
  GitMerge,
  Loader2,
  Mic,
  Pause,
  Play,
  RefreshCw,
  Scissors,
  Sparkles,
  Square,
  Trash2,
  Upload
} from 'lucide-react';
import type { TranscriptSegment } from '../../electron/types';

interface SegmentFeedProps {
  hideHeader?: boolean;
  segments: TranscriptSegment[];
  pendingCount: number;
  ollamaEnabled: boolean;
  scenarioName: string;
  batchPolishOnStop: boolean;
  onToggleBatchPolish: () => void;
  onFlushBuffered: () => void;
  isRecording: boolean;
  isPaused: boolean;
  recordingSeconds: number;
  audioLevel: number;
  isSpeaking: boolean;
  canRecord: boolean;
  recordDisabledReason?: string;
  onStartRecording: () => void;
  onTogglePause: () => void;
  onStopRecording: () => void;
  onForceCut: () => void;
  onSubmitText: (rawText: string) => void;
  onImportAudioFiles: () => void;
  onOpenImportTextModal: () => void;
  onRetryPolish: (segmentId: string) => void;
  onWhisperTranscribeSegment?: (segmentId: string, filePath: string) => void;
  onMergeWithPrevious: (segmentId: string) => void;
  onDeleteSegment: (segmentId: string) => void;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(
    d.getSeconds()
  ).padStart(2, '0')}`;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const SegmentFeed: React.FC<SegmentFeedProps> = ({
  hideHeader = false,
  segments,
  pendingCount,
  ollamaEnabled,
  scenarioName,
  batchPolishOnStop,
  onToggleBatchPolish,
  onFlushBuffered,
  isRecording,
  isPaused,
  recordingSeconds,
  audioLevel,
  isSpeaking,
  canRecord,
  recordDisabledReason,
  onStartRecording,
  onTogglePause,
  onStopRecording,
  onForceCut,
  onSubmitText,
  onImportAudioFiles,
  onOpenImportTextModal,
  onRetryPolish,
  onWhisperTranscribeSegment,
  onMergeWithPrevious,
  onDeleteSegment
}) => {
  const [draftText, setDraftText] = useState('');
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const handlePlaySegmentAudio = async (segId: string, filePath: string) => {
    if (playingAudioId === segId) {
      audioElRef.current?.pause();
      setPlayingAudioId(null);
      return;
    }
    try {
      audioElRef.current?.pause();
      const bytes = await window.voiceAPI.readFileBytes(filePath);
      const mime = filePath.endsWith('.m4a')
        ? 'audio/mp4'
        : filePath.endsWith('.ogg')
        ? 'audio/ogg'
        : filePath.endsWith('.wav')
        ? 'audio/wav'
        : 'audio/webm';
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.onended = () => {
        setPlayingAudioId(null);
        URL.revokeObjectURL(url);
      };
      audioElRef.current = audio;
      setPlayingAudioId(segId);
      await audio.play();
    } catch {
      setPlayingAudioId(null);
    }
  };

  useEffect(() => {
    return () => {
      audioElRef.current?.pause();
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [segments.length]);

  const handleSendDraft = () => {
    const clean = draftText.trim();
    if (!clean) return;
    onSubmitText(clean);
    setDraftText('');
    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
    }
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setDraftText(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(180, Math.max(44, el.scrollHeight))}px`;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSendDraft();
    }
  };

  const bars = 14;
  const activeBars = Math.round(audioLevel * bars);
  const rawOnlySegments = segments.filter((s) => s.status === 'raw-only' && s.rawText.trim());

  const handlePolishAllRaw = () => {
    rawOnlySegments.forEach((seg, idx) => {
      window.setTimeout(() => onRetryPolish(seg.id), idx * 120);
    });
  };

  return (
    <main className={`panel panel-middle ${hideHeader ? 'no-header' : ''}`}>
      {!hideHeader && (
        <div className="panel-header">
          <div>
            <h2>实时录入与校对流</h2>
            <p className="subtitle">当前模式：{scenarioName}</p>
          </div>
          <div className="header-badges">
            <button
              className={`batch-mode-pill ${batchPolishOnStop ? 'active' : ''}`}
              onClick={onToggleBatchPolish}
              title={
                batchPolishOnStop
                  ? '当前：停录后再整段统一校对（适合一口气口述长段落，彻底不拆句）。点击切回实时防断句校对'
                  : '当前：实时校对（未完句自动暂存拼接）。点击切换为「停录整段校对」'
              }
            >
              {batchPolishOnStop ? '停录整段校对' : '实时防断句'}
            </button>
            <span className="pill-count">{segments.length} 段</span>
            {pendingCount > 0 && (
              <span className="pill-busy">
                <Loader2 size={12} className="spin" /> 处理中 {pendingCount}
              </span>
            )}
          </div>
        </div>
      )}

      {rawOnlySegments.length > 0 && ollamaEnabled && (
        <div className="raw-polish-banner">
          <span className="muted">检测到 {rawOnlySegments.length} 段未校对原文</span>
          <button
            className="batch-mode-pill active"
            onClick={handlePolishAllRaw}
            title="将本章所有「原文」段落一键发送给本地 AI 校对生成正文"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <Sparkles size={11} />
            <span>一键 AI 校对原文</span>
          </button>
        </div>
      )}

      <div className="segment-list">
        {segments.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon-ring">
              <Mic size={22} />
            </div>
            <p className="empty-title">开始口述，或直接在下方输入/粘贴文字</p>
            <p className="empty-desc">
              支持边说边转写、直接粘贴一段录音草稿、或导入本地音频文件。每一段都会按当前模式独立校对，并自动汇总保存到左侧完整文稿。
            </p>
          </div>
        ) : (
          segments.map((seg, idx) => (
            <article key={seg.id} className={`segment-card status-${seg.status}`}>
              <div className="segment-meta">
                <span className="seg-index">#{seg.index}</span>
                <span className="seg-time">{formatTime(seg.createdAt)}</span>
                <span className="seg-dur">
                  {seg.durationMs > 0 ? `${(seg.durationMs / 1000).toFixed(1)}s 语音` : '文本录入'}
                </span>
                {seg.transcribeMs !== undefined && (
                  <span className="seg-perf">转写 {(seg.transcribeMs / 1000).toFixed(1)}s</span>
                )}
                {seg.polishMs !== undefined && (
                  <span className="seg-perf">校对 {(seg.polishMs / 1000).toFixed(1)}s</span>
                )}

                <div className="seg-actions">
                  {seg.status === 'transcribing' && (
                    <span className="seg-badge busy">
                      <Loader2 size={11} className="spin" /> 转写中
                    </span>
                  )}
                  {seg.status === 'buffering' && (
                    <button
                      className="seg-badge buffering"
                      onClick={onFlushBuffered}
                      title="正在等待续句拼接，点击立即发送校对"
                    >
                      等续句… 立即校对
                    </button>
                  )}
                  {seg.status === 'polishing' && (
                    <span className="seg-badge ai">
                      <Sparkles size={11} /> AI 校对中
                    </span>
                  )}
                  {seg.status === 'done' && <span className="seg-badge ok">已校对</span>}
                  {seg.status === 'raw-only' && <span className="seg-badge raw">原文</span>}
                  {seg.status === 'error' && (
                    <span className="seg-badge err">
                      <AlertTriangle size={11} /> 异常
                    </span>
                  )}

                  {idx > 0 &&
                    seg.status !== 'transcribing' &&
                    seg.status !== 'polishing' &&
                    seg.status !== 'buffering' && (
                      <button
                        className="icon-btn-sm"
                        onClick={() => onMergeWithPrevious(seg.id)}
                        title="合并上一段并重新校对（修复跨段拆句）"
                      >
                        <GitMerge size={12} />
                      </button>
                    )}

                  {seg.audioFilePath && seg.status !== 'transcribing' && (
                    <>
                      <button
                        className="icon-btn-sm"
                        onClick={() => void handlePlaySegmentAudio(seg.id, seg.audioFilePath!)}
                        title={playingAudioId === seg.id ? '停止试听录音' : '试听灵读回传原声录音'}
                      >
                        {playingAudioId === seg.id ? <Square size={11} /> : <Play size={11} />}
                      </button>
                      {onWhisperTranscribeSegment && (
                        <button
                          className="seg-badge ai"
                          onClick={() => onWhisperTranscribeSegment(seg.id, seg.audioFilePath!)}
                          title="用灵笔本地 Whisper 引擎高精度重转此录音并送 AI 校对"
                          style={{ cursor: 'pointer', border: 'none' }}
                        >
                          <Mic size={10} /> Whisper 精转
                        </button>
                      )}
                    </>
                  )}

                  {seg.rawText &&
                    ollamaEnabled &&
                    seg.status !== 'transcribing' &&
                    seg.status !== 'polishing' &&
                    seg.status !== 'buffering' && (
                      <button
                        className="icon-btn-sm"
                        onClick={() => onRetryPolish(seg.id)}
                        title="用当前模式重新校对此段"
                      >
                        <RefreshCw size={12} />
                      </button>
                    )}
                  <button
                    className="icon-btn-sm danger"
                    onClick={() => onDeleteSegment(seg.id)}
                    title="删除该段"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>

              {seg.status === 'transcribing' ? (
                <div className="seg-body muted">正在通过 Whisper.cpp 离线识别这段语音...</div>
              ) : (
                <>
                  <div className="seg-body">
                    {seg.polishedText || seg.rawText || (
                      <span className="muted">（未识别到有效语音）</span>
                    )}
                  </div>
                  {seg.polishedText && seg.rawText && seg.polishedText !== seg.rawText && (
                    <div className="seg-raw-compare">
                      <span className="raw-tag">原句</span>
                      <span>{seg.rawText}</span>
                    </div>
                  )}
                  {seg.error && <div className="seg-error">{seg.error}</div>}
                </>
              )}
            </article>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {/* Bottom AI-Style Composer */}
      <div className="composer-dock">
        {isRecording && (
          <div className="recording-live-bar">
            <div className="live-indicator">
              <span className={`live-pulse ${isPaused ? 'paused' : ''}`} />
              <span>{isPaused ? '录音已暂停' : isSpeaking ? '正在识别人声...' : '监听中，停顿自动出字'}</span>
              <span className="live-timer">{formatDuration(recordingSeconds)}</span>
            </div>

            <div className="live-meter" aria-label="音量波形">
              {Array.from({ length: bars }).map((_, idx) => {
                const lit = !isPaused && idx < activeBars;
                const high = idx > bars * 0.72;
                return (
                  <span
                    key={idx}
                    className={`live-meter-bar ${lit ? (high ? 'hot' : 'lit') : ''}`}
                  />
                );
              })}
            </div>

            <div className="live-controls">
              <button
                className="btn btn-xs btn-secondary"
                onClick={onForceCut}
                title="立即切出当前语音并转写"
              >
                <Scissors size={12} /> 立即出字
              </button>
              <button className="btn btn-xs btn-secondary" onClick={onTogglePause}>
                {isPaused ? <Play size={12} /> : <Pause size={12} />}
                <span>{isPaused ? '继续' : '暂停'}</span>
              </button>
              <button className="btn btn-xs btn-danger" onClick={onStopRecording}>
                <Square size={11} /> 停止
              </button>
            </div>
          </div>
        )}

        <div className={`composer-box ${isRecording ? 'is-recording' : ''}`}>
          <textarea
            ref={inputRef}
            className="composer-textarea"
            rows={2}
            value={draftText}
            onChange={handleTextareaChange}
            onKeyDown={handleKeyDown}
            placeholder="输入或粘贴口述草稿（Ctrl+Enter 校对写入）..."
          />

          <div className="composer-footer">
            <div className="composer-left-tools">
              <button
                className={`composer-icon-tool ${!canRecord ? 'needs-setup' : ''}`}
                onClick={onImportAudioFiles}
                title={canRecord ? '导入本地音频文件转写（支持大音频自动切片）' : recordDisabledReason}
              >
                <FileAudio size={15} />
              </button>
              <button
                className="composer-icon-tool"
                onClick={onOpenImportTextModal}
                title="批量导入长文本或 .txt/.md 文件"
              >
                <Upload size={15} />
              </button>
              {draftText.trim().length > 0 && (
                <span className="composer-char-hint">
                  <FileText size={11} /> {draftText.trim().length} 字
                </span>
              )}
            </div>

            <div className="composer-right-tools">
              {!isRecording && (
                <button
                  className={`composer-voice-btn ${!canRecord ? 'needs-setup' : ''}`}
                  onClick={onStartRecording}
                  title={canRecord ? '开始实时边录边转 (Alt+R)' : recordDisabledReason}
                >
                  <Mic size={14} />
                  <span>{canRecord ? '语音' : '需模型'}</span>
                </button>
              )}

              <button
                className={`composer-send-circle ${draftText.trim() ? 'ready' : ''}`}
                onClick={handleSendDraft}
                disabled={!draftText.trim()}
                title={ollamaEnabled ? '发送 AI 校对并写入 (Ctrl+Enter)' : '直接写入文稿 (Ctrl+Enter)'}
              >
                <ArrowUp size={15} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
};
