import React, { useEffect, useState } from 'react';
import { ArrowUpRight, BookOpen, Copy, Check, Loader2, Pin, Search, X } from 'lucide-react';
import type { BookSearchMatch, SessionDocument } from '../../electron/types';

interface BookSearchModalProps {
  open: boolean;
  bookId: string;
  bookName: string;
  initialQuery?: string;
  onClose: () => void;
  onJumpToChapter: (sessionId: string) => void;
  onPinToRightRail?: (doc: SessionDocument) => void;
}

export const BookSearchModal: React.FC<BookSearchModalProps> = ({
  open,
  bookId,
  bookName,
  initialQuery,
  onClose,
  onJumpToChapter,
  onPinToRightRail
}) => {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<BookSearchMatch[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<SessionDocument | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [copiedPreview, setCopiedPreview] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (open && initialQuery && initialQuery.trim()) {
      const q = initialQuery.trim();
      setQuery(q);
      setSearching(true);
      setHasSearched(true);
      void window.voiceAPI
        .searchBookText({ bookId, query: q })
        .then((hits) => {
          setResults(hits);
          if (hits.length > 0) {
            void loadPreview(hits[0].sessionId);
          } else {
            setPreviewDoc(null);
          }
        })
        .finally(() => setSearching(false));
    }
  }, [open, initialQuery, bookId]);

  if (!open) return null;

  const runSearch = async () => {
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    setHasSearched(true);
    try {
      const hits = await window.voiceAPI.searchBookText({ bookId, query: q });
      setResults(hits);
      if (hits.length > 0) {
        void loadPreview(hits[0].sessionId);
      } else {
        setPreviewDoc(null);
      }
    } finally {
      setSearching(false);
    }
  };

  const loadPreview = async (sessionId: string) => {
    setLoadingPreview(true);
    try {
      const doc = await window.voiceAPI.loadSession(sessionId);
      setPreviewDoc(doc);
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleCopyPreview = async () => {
    if (!previewDoc?.fullText) return;
    await navigator.clipboard.writeText(previewDoc.fullText);
    setCopiedPreview(true);
    setTimeout(() => setCopiedPreview(false), 1400);
  };

  const renderHighlightedPreview = (text: string, q: string) => {
    const cleanQ = q.trim();
    if (!cleanQ) return text;
    const escaped = cleanQ.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
    return parts.map((part, idx) =>
      part.toLowerCase() === cleanQ.toLowerCase() ? (
        <mark key={idx} className="book-search-mark">
          {part}
        </mark>
      ) : (
        <React.Fragment key={idx}>{part}</React.Fragment>
      )
    );
  };

  const totalMatches = results.reduce((sum, r) => sum + r.matchCount, 0);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-book-search" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="inline-row">
            <Search size={15} />
            <strong>全书剧情检索与对照 · 《{bookName}》</strong>
          </div>
          <button className="icon-btn-sm" onClick={onClose} title="关闭 (Esc)">
            <X size={16} />
          </button>
        </div>

        <div className="book-search-bar">
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void runSearch();
            }}
            placeholder="输入人名、道具、伏笔或台词关键词，按回车全书秒搜（不离开当前写作章节）..."
          />
          <button
            className="btn btn-sm btn-primary"
            disabled={!query.trim() || searching}
            onClick={() => void runSearch()}
          >
            {searching ? <Loader2 size={13} className="spin" /> : <Search size={13} />}
            <span>检索全书</span>
          </button>
        </div>

        <div className="book-search-body">
          {/* Left: Matching Chapters & Snippets */}
          <div className="book-search-results">
            {!hasSearched ? (
              <div className="story-empty">
                输入关键词后，将快速扫描本书全部章节，方便你防吃书、查前文设定，完全不打断当前码字进度。
              </div>
            ) : searching ? (
              <div className="story-empty">
                <Loader2 size={14} className="spin" /> 正在扫描全书章节...
              </div>
            ) : results.length === 0 ? (
              <div className="story-empty">全书未找到包含「{query}」的章节。</div>
            ) : (
              <>
                <div className="book-search-summary">
                  共命中 {results.length} 章 · {totalMatches} 处
                </div>
                {results.map((hit) => {
                  const active = previewDoc?.id === hit.sessionId;
                  return (
                    <button
                      key={hit.sessionId}
                      className={`book-search-hit ${active ? 'active' : ''}`}
                      onClick={() => void loadPreview(hit.sessionId)}
                    >
                      <div className="book-search-hit-head">
                        <strong>{hit.title}</strong>
                        <span className="story-badge">{hit.matchCount} 处</span>
                      </div>
                      <div className="book-search-snippets">
                        {hit.snippets.slice(0, 3).map((sn, i) => (
                          <div key={i} className="book-search-snippet">
                            {sn.before}
                            <mark className="book-search-mark">{sn.match}</mark>
                            {sn.after}
                          </div>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </>
            )}
          </div>

          {/* Right: Live Chapter Side-by-Side Preview */}
          <div className="book-search-preview">
            {loadingPreview ? (
              <div className="story-empty">
                <Loader2 size={14} className="spin" /> 载入章节预览...
              </div>
            ) : !previewDoc ? (
              <div className="story-empty">
                <BookOpen size={18} style={{ opacity: 0.4, marginBottom: 6 }} />
                <div>点击左侧命中章节，在此处直接对照阅读原文</div>
              </div>
            ) : (
              <>
                <div className="book-preview-head">
                  <div>
                    <strong>{previewDoc.title}</strong>
                    <span className="muted" style={{ marginLeft: 8, fontSize: 11.5 }}>
                      {(previewDoc.fullText || '').length.toLocaleString()} 字
                    </span>
                  </div>
                  <div className="inline-row">
                    <button className="btn btn-xs btn-secondary" onClick={() => void handleCopyPreview()}>
                      {copiedPreview ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedPreview ? '已复制' : '复制'}</span>
                    </button>
                    {onPinToRightRail && (
                      <button
                        className="btn btn-xs btn-secondary"
                        onClick={() => {
                          onPinToRightRail(previewDoc);
                          onClose();
                        }}
                        title="把本章钉在右侧对照阅读，不打断当前写作"
                      >
                        <Pin size={12} /> 钉在右侧对照
                      </button>
                    )}
                    <button
                      className="btn btn-xs btn-primary"
                      onClick={() => {
                        onJumpToChapter(previewDoc.id);
                        onClose();
                      }}
                    >
                      <ArrowUpRight size={12} /> 跳转到此章
                    </button>
                  </div>
                </div>
                <div className="book-preview-content">
                  {renderHighlightedPreview(previewDoc.fullText || '（本章暂无内容）', query)}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
