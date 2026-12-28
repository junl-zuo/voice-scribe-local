import React, { useMemo, useState } from 'react';
import { FileText, Sparkles, Upload, X } from 'lucide-react';

interface ImportTextModalProps {
  open: boolean;
  ollamaReady: boolean;
  onClose: () => void;
  onSubmit: (rawText: string, maxCharsPerChunk: number) => void;
}

export function splitLongTextIntoChunks(text: string, maxChars = 300): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];

  for (const para of paragraphs) {
    if (para.length <= maxChars) {
      chunks.push(para);
      continue;
    }

    // Split long paragraph by sentence punctuation first
    const sentences = para.split(/(?<=[。！？!?\.；;])\s*/).filter(Boolean);
    let current = '';

    for (const sentence of sentences) {
      if (sentence.length > maxChars) {
        if (current) {
          chunks.push(current.trim());
          current = '';
        }
        // Hard-split extremely long unpunctuated speech transcripts
        for (let i = 0; i < sentence.length; i += maxChars) {
          const piece = sentence.slice(i, i + maxChars).trim();
          if (piece) chunks.push(piece);
        }
        continue;
      }

      if ((current + sentence).length > maxChars && current) {
        chunks.push(current.trim());
        current = sentence;
      } else {
        current += sentence;
      }
    }

    if (current.trim()) {
      chunks.push(current.trim());
    }
  }

  return chunks;
}

export const ImportTextModal: React.FC<ImportTextModalProps> = ({
  open,
  ollamaReady,
  onClose,
  onSubmit
}) => {
  const [rawText, setRawText] = useState('');
  const [maxChars, setMaxChars] = useState(300);
  const [fileName, setFileName] = useState<string | null>(null);

  const chunks = useMemo(() => splitLongTextIntoChunks(rawText, maxChars), [rawText, maxChars]);

  if (!open) return null;

  const handlePickFile = async () => {
    const picked = await window.voiceAPI.pickTextFile();
    if (picked) {
      setRawText(picked.content);
      setFileName(picked.fileName);
    }
  };

  const handleConfirm = () => {
    if (!rawText.trim()) return;
    onSubmit(rawText, maxChars);
    setRawText('');
    setFileName(null);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <FileText size={16} />
            <span>导入 / 粘贴录音文本进行 AI 逐段修正</span>
          </div>
          <button className="icon-btn-sm" onClick={onClose} title="关闭">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="modal-toolbar">
            <button className="btn btn-xs btn-secondary" onClick={() => void handlePickFile()}>
              <Upload size={12} />
              <span>从 .txt / .md / .srt 文件导入</span>
            </button>
            {fileName && <span className="muted">已载入: {fileName}</span>}

            <label className="chunk-size-control">
              <span>每段切分上限:</span>
              <select
                value={maxChars}
                onChange={(e) => setMaxChars(Number(e.target.value))}
              >
                <option value={200}>200 字 (1B 模型最稳)</option>
                <option value={300}>300 字 (推荐)</option>
                <option value={500}>500 字 (3B~4B 模型)</option>
                <option value={800}>800 字</option>
              </select>
            </label>
          </div>

          <textarea
            className="modal-textarea"
            rows={12}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="把原始录音文字粘贴到这里（支持几千到几万字长文本）。提交后会自动按段落切分，逐段发给本地 Ollama 纠错加标点，并完整汇总保存到最右侧文稿区..."
          />

          <div className="modal-hint-row">
            <span>
              共 <strong>{rawText.trim().length.toLocaleString()}</strong> 字，将自动切分为{' '}
              <strong>{chunks.length}</strong> 段逐段处理
            </span>
            {!ollamaReady && (
              <span className="text-warn">
                当前未启用或未连接 Ollama，提交后将先保留原文（连接 Ollama 后可单段重修）
              </span>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>
            取消
          </button>
          <button
            className="btn btn-primary"
            disabled={chunks.length === 0}
            onClick={handleConfirm}
          >
            <Sparkles size={14} />
            <span>
              {ollamaReady
                ? `开始逐段 AI 修正 (${chunks.length} 段)`
                : `导入到文稿 (${chunks.length} 段)`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
