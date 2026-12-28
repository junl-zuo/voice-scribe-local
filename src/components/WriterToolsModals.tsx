import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Lightbulb,
  Plus,
  RotateCcw,
  Search,
  Stethoscope,
  Trash2,
  X
} from 'lucide-react';
import type { ChapterSnapshot, ForeshadowNote } from '../../electron/types';
import { analyzeWritingText } from '../utils/writingChecker';

/* ---------- 1. Foreshadow & Inspiration Scratchpad Modal ---------- */
interface ForeshadowModalProps {
  open: boolean;
  bookName: string;
  notes: ForeshadowNote[];
  onClose: () => void;
  onChange: (next: ForeshadowNote[]) => void;
}

export const ForeshadowModal: React.FC<ForeshadowModalProps> = ({
  open,
  bookName,
  notes,
  onClose,
  onChange
}) => {
  const [draft, setDraft] = useState('');

  if (!open) return null;

  const unresolvedCount = notes.filter((n) => !n.resolved).length;

  const handleAdd = () => {
    const clean = draft.trim();
    if (!clean) return;
    onChange([
      {
        id: `fs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: Date.now(),
        text: clean,
        resolved: false
      },
      ...notes
    ]);
    setDraft('');
  };

  const handleToggle = (id: string) => {
    onChange(notes.map((n) => (n.id === id ? { ...n, resolved: !n.resolved } : n)));
  };

  const handleDelete = (id: string) => {
    onChange(notes.filter((n) => n.id !== id));
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card writer-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <Lightbulb size={16} />
            <span>
              《{bookName}》伏笔与灵感便签 ({unresolvedCount} 条待填坑)
            </span>
          </div>
          <button className="icon-btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="inline-row">
            <input
              type="text"
              className="writer-input"
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
              placeholder="随手记下一个脑洞、台词或未来要填的伏笔，回车保存..."
            />
            <button className="btn btn-primary" onClick={handleAdd} disabled={!draft.trim()}>
              <Plus size={14} /> 记下
            </button>
          </div>

          {notes.length === 0 ? (
            <div className="writer-empty">
              暂无灵感或伏笔记录。写正文时灵光一闪，随时点这里 2 秒记下来，不怕忘坑。
            </div>
          ) : (
            <div className="foreshadow-list">
              {notes.map((note) => (
                <div key={note.id} className={`foreshadow-item ${note.resolved ? 'resolved' : ''}`}>
                  <button
                    className={`foreshadow-check ${note.resolved ? 'checked' : ''}`}
                    onClick={() => handleToggle(note.id)}
                    title={note.resolved ? '标记为未填坑' : '标记为已填坑'}
                  >
                    {note.resolved && <Check size={11} />}
                  </button>
                  <div className="foreshadow-content">
                    <div className="foreshadow-text">{note.text}</div>
                    <div className="foreshadow-meta">
                      {new Date(note.createdAt).toLocaleString()} ·{' '}
                      {note.resolved ? '已填坑' : '待填坑'}
                    </div>
                  </div>
                  <button
                    className="icon-btn-sm danger"
                    onClick={() => handleDelete(note.id)}
                    title="删除"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ---------- 2. Chapter Time Machine (Snapshots) Modal ---------- */
interface SnapshotsModalProps {
  open: boolean;
  chapterTitle: string;
  currentText: string;
  snapshots: ChapterSnapshot[];
  onClose: () => void;
  onCreateSnapshot: (label: string) => void;
  onRestoreSnapshot: (snap: ChapterSnapshot) => void;
  onDeleteSnapshot: (id: string) => void;
}

interface DiffLine {
  type: 'same' | 'removed' | 'added';
  text: string;
}

function computeLineDiff(oldText: string, newText: string): DiffLine[] {
  const a = oldText.replace(/\r\n/g, '\n').split('\n');
  const b = newText.replace(/\r\n/g, '\n').split('\n');
  const n = a.length;
  const m = b.length;

  // Guard for very long chapters so diff stays instantaneous
  if (n * m > 250_000) {
    const out: DiffLine[] = [];
    const maxLen = Math.max(n, m);
    for (let i = 0; i < maxLen; i++) {
      if (a[i] === b[i]) {
        if (a[i] !== undefined) out.push({ type: 'same', text: a[i] });
      } else {
        if (a[i] !== undefined) out.push({ type: 'removed', text: a[i] });
        if (b[i] !== undefined) out.push({ type: 'added', text: b[i] });
      }
    }
    return out;
  }

  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: 'removed', text: a[i] });
      i++;
    } else {
      out.push({ type: 'added', text: b[j] });
      j++;
    }
  }
  while (i < n) out.push({ type: 'removed', text: a[i++] });
  while (j < m) out.push({ type: 'added', text: b[j++] });
  return out;
}

export const SnapshotsModal: React.FC<SnapshotsModalProps> = ({
  open,
  chapterTitle,
  currentText,
  snapshots,
  onClose,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot
}) => {
  const [labelDraft, setLabelDraft] = useState('');
  const [diffSnapId, setDiffSnapId] = useState<string | null>(null);

  const diffTarget = useMemo(
    () => snapshots.find((s) => s.id === diffSnapId) || null,
    [snapshots, diffSnapId]
  );

  const diffLines = useMemo(
    () => (diffTarget ? computeLineDiff(diffTarget.fullText, currentText) : []),
    [diffTarget, currentText]
  );

  if (!open) return null;

  const handleSaveNow = () => {
    onCreateSnapshot(labelDraft.trim() || '手动快照');
    setLabelDraft('');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card writer-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <Clock size={16} />
            <span>章节时光机 · {chapterTitle}</span>
          </div>
          <button className="icon-btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="inline-row">
            <input
              type="text"
              className="writer-input"
              value={labelDraft}
              onChange={(e) => setLabelDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSaveNow()}
              placeholder="快照备注（可选，如：大改前备份 / 初稿）"
            />
            <button className="btn btn-primary" onClick={handleSaveNow}>
              <Plus size={14} /> 存当前快照
            </button>
          </div>

          {snapshots.length === 0 ? (
            <div className="writer-empty">
              暂无历史快照。大改剧情前点一下「存当前快照」，写崩了随时一键回退（恢复前会自动备份当前版本）。
            </div>
          ) : (
            <div className="snapshot-list">
              {snapshots.map((snap) => (
                <div key={snap.id} className="snapshot-item">
                  <div className="snapshot-head">
                    <strong>{snap.label}</strong>
                    <span className="muted">
                      {snap.charCount.toLocaleString()} 字 ·{' '}
                      {new Date(snap.createdAt).toLocaleString()}
                    </span>
                    <div className="inline-row" style={{ marginLeft: 'auto' }}>
                      <button
                        className={`btn btn-xs ${diffSnapId === snap.id ? 'btn-primary' : 'btn-ghost'}`}
                        onClick={() => setDiffSnapId(diffSnapId === snap.id ? null : snap.id)}
                        title="对比此快照与当前正文的红绿增删差异"
                      >
                        {diffSnapId === snap.id ? '收起对比' : '红绿对比'}
                      </button>
                      <button
                        className="btn btn-xs btn-secondary"
                        onClick={() => {
                          onRestoreSnapshot(snap);
                          onClose();
                        }}
                      >
                        <RotateCcw size={11} /> 恢复此版
                      </button>
                      <button
                        className="icon-btn-sm danger"
                        onClick={() => onDeleteSnapshot(snap.id)}
                        title="删除快照"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                  {diffSnapId === snap.id ? (
                    <div className="snapshot-diff-box">
                      <div className="snapshot-diff-legend">
                        <span className="diff-tag-rem">红：快照旧版被删</span>
                        <span className="diff-tag-add">绿：当前新版新增</span>
                      </div>
                      {diffLines.every((l) => l.type === 'same') ? (
                        <div className="field-hint">该快照与当前正文内容完全一致，无差异。</div>
                      ) : (
                        <div className="snapshot-diff-lines">
                          {diffLines.map((line, idx) => (
                            <div key={idx} className={`diff-line diff-${line.type}`}>
                              <span className="diff-prefix">
                                {line.type === 'removed' ? '-' : line.type === 'added' ? '+' : ' '}
                              </span>
                              <span>{line.text || ' '}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="snapshot-preview">
                      {snap.fullText.slice(0, 120) || '（空白版本）'}
                      {snap.fullText.length > 120 ? '…' : ''}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ---------- 3. Writing Checkup (Crutch & Repeated Words) Modal ---------- */
interface CheckupModalProps {
  open: boolean;
  fullText: string;
  onClose: () => void;
  onSearchWord: (word: string) => void;
}

export const CheckupModal: React.FC<CheckupModalProps> = ({
  open,
  fullText,
  onClose,
  onSearchWord
}) => {
  const [sensitiveRaw, setSensitiveRaw] = useState<string>(() => {
    return window.localStorage.getItem('voicescribe_sensitive_words_v1') || '';
  });
  const [editingSensitive, setEditingSensitive] = useState(false);

  const sensitiveList = useMemo(
    () =>
      sensitiveRaw
        .split(/[\n,，、;；]+/)
        .map((w) => w.trim())
        .filter(Boolean),
    [sensitiveRaw]
  );

  const report = useMemo(
    () => (open ? analyzeWritingText(fullText, sensitiveList) : null),
    [open, fullText, sensitiveList]
  );

  if (!open || !report) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card writer-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <Stethoscope size={16} />
            <span>本章文稿体检（敏感词 / 口癖 / 重复词 / 长句）</span>
          </div>
          <button className="icon-btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="checkup-summary">
            纯文字 <strong>{report.totalChars.toLocaleString()}</strong> 字 · 共{' '}
            <strong>{report.paragraphCount}</strong> 段 · 点击任意词可直接打开查找替换定位修改
          </div>

          <div className="checkup-block">
            <div className="settings-row-between">
              <div className="checkup-label">
                自定义敏感词 / 平台违禁词扫描（词库 {sensitiveList.length} 词）
              </div>
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => setEditingSensitive((v) => !v)}
              >
                {editingSensitive ? '收起词库' : '编辑词库'}
              </button>
            </div>
            {editingSensitive && (
              <textarea
                className="prompt-textarea"
                rows={3}
                value={sensitiveRaw}
                onChange={(e) => {
                  setSensitiveRaw(e.target.value);
                  window.localStorage.setItem('voicescribe_sensitive_words_v1', e.target.value);
                }}
                placeholder="输入你需要防踩雷的敏感词或平台违禁词，用逗号、顿号或换行分隔（自动保存）..."
              />
            )}
            {sensitiveList.length === 0 ? (
              <div className="field-hint">
                暂未配置词库，点右上角「编辑词库」填入常见平台违禁词后即可每次一键扫雷。
              </div>
            ) : report.sensitiveHits.length === 0 ? (
              <div className="field-hint text-ok">✓ 通过！本章未命中自定义敏感词库。</div>
            ) : (
              <div className="name-chips-wrap">
                {report.sensitiveHits.map((item) => (
                  <button
                    key={item.word}
                    className="candidate-chip sensitive-hit-chip"
                    onClick={() => {
                      onSearchWord(item.word);
                      onClose();
                    }}
                  >
                    <AlertCircle size={11} /> {item.word} <strong>×{item.count}</strong>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="checkup-block">
            <div className="checkup-label">未闭合 / 漏配对引号检测（“” 与 ""）</div>
            {report.unclosedQuoteLines.length === 0 ? (
              <div className="field-hint text-ok">✓ 完美！本章所有对话引号均已成对闭合。</div>
            ) : (
              <div className="long-sentence-list">
                {report.unclosedQuoteLines.map((item) => (
                  <button
                    key={item.paragraphIndex}
                    className="long-sentence-item clickable-check-row"
                    onClick={() => {
                      onSearchWord(item.snippet);
                      onClose();
                    }}
                  >
                    <AlertCircle size={12} style={{ color: '#dc2626', flexShrink: 0 }} />
                    <span>第 {item.paragraphIndex} 段：{item.preview}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="checkup-block">
            <div className="checkup-label">常见口癖 / 衔接词高频提醒</div>
            {report.crutchWords.length === 0 ? (
              <div className="field-hint">很干净！本章未发现高频口癖词。</div>
            ) : (
              <div className="name-chips-wrap">
                {report.crutchWords.map((item) => (
                  <button
                    key={item.word}
                    className="candidate-chip"
                    onClick={() => {
                      onSearchWord(item.word);
                      onClose();
                    }}
                  >
                    <Search size={11} /> {item.word} <strong>×{item.count}</strong>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="checkup-block">
            <div className="checkup-label">其他高频重复双字词（出现 ≥ 4 次）</div>
            {report.repeatedPhrases.length === 0 ? (
              <div className="field-hint">未检测到异常高频重复词。</div>
            ) : (
              <div className="name-chips-wrap">
                {report.repeatedPhrases.map((item) => (
                  <button
                    key={item.word}
                    className="candidate-chip"
                    onClick={() => {
                      onSearchWord(item.word);
                      onClose();
                    }}
                  >
                    <Search size={11} /> {item.word} <strong>×{item.count}</strong>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="checkup-block">
            <div className="checkup-label">超长无句号长句预警（超过 65 字）</div>
            {report.longSentences.length === 0 ? (
              <div className="field-hint">节奏良好，无超长喘不过气的长句。</div>
            ) : (
              <div className="long-sentence-list">
                {report.longSentences.map((s, idx) => (
                  <div key={idx} className="long-sentence-item">
                    <AlertCircle size={12} />
                    <span>{s.preview}</span>
                    <span className="muted">({s.length}字)</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
